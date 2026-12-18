-- ============================================================================
-- BreedHub — Comments and Reviews become real, cross-client features.
--
-- Two problems this fixes:
--
--   1. COUNTERS WERE NEVER MAINTAINED.
--      `posts.like_count`, `comment_count` and `save_count` are read by the
--      website and by all four apps, but nothing ever wrote them — they sat at
--      zero forever. The apps each maintained their own idea of the count in
--      local state, so the website and the Buyer app could disagree. Triggers
--      now own the counters, so every interface reads the same numbers.
--
--   2. REVIEWS COULD NOT ACTUALLY WORK.
--      There was no unique constraint (unlimited review spam), no self-review
--      block, no admin moderation policy, and no way for the reviewed party to
--      read reviews about themselves. Status also defaulted to 'pending' while
--      the only read policy required 'visible', so a posted review was
--      invisible to literally everyone — including the admins who were supposed
--      to approve it. Reviews are now post-moderated: they publish
--      immediately and Nate hides/restores/removes them from the Admin Center.
--      Reviewers can edit their own text; they cannot change the review's
--      status, and neither reviewers nor their subjects can delete a review.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. COUNTER MAINTENANCE
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.sync_post_counters(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_post_id is null then
    return;
  end if;
  update public.posts p
     set comment_count = (
           select count(*) from public.comments c
           where c.post_id = p_post_id and c.hidden = false
         ),
         like_count = (
           select count(*) from public.likes l
           where l.target_type = 'post' and l.target_id = p_post_id
         ),
         save_count = (
           select count(*) from public.saved_items s
           where s.target_type = 'post' and s.target_id = p_post_id
         )
   where p.id = p_post_id;
end $$;

revoke execute on function public.sync_post_counters(uuid) from public;
revoke execute on function public.sync_post_counters(uuid) from anon;
revoke execute on function public.sync_post_counters(uuid) from authenticated;

-- Comments (including hiding, which removes a comment from the public count).
create or replace function public.trg_sync_counters_comments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.sync_post_counters(old.post_id);
    return old;
  end if;
  if tg_op = 'UPDATE' and new.post_id is distinct from old.post_id then
    perform public.sync_post_counters(old.post_id);
  end if;
  perform public.sync_post_counters(new.post_id);
  return new;
end $$;

drop trigger if exists trg_counters_comments on public.comments;
create trigger trg_counters_comments
  after insert or update of hidden, post_id or delete on public.comments
  for each row execute function public.trg_sync_counters_comments();

-- Likes on posts.
create or replace function public.trg_sync_counters_likes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.target_type = 'post' then
      perform public.sync_post_counters(old.target_id);
    end if;
    return old;
  end if;
  if new.target_type = 'post' then
    perform public.sync_post_counters(new.target_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_counters_likes on public.likes;
create trigger trg_counters_likes
  after insert or delete on public.likes
  for each row execute function public.trg_sync_counters_likes();

-- Saves of posts.
create or replace function public.trg_sync_counters_saves()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.target_type = 'post' then
      perform public.sync_post_counters(old.target_id);
    end if;
    return old;
  end if;
  if new.target_type = 'post' then
    perform public.sync_post_counters(new.target_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_counters_saves on public.saved_items;
create trigger trg_counters_saves
  after insert or delete on public.saved_items
  for each row execute function public.trg_sync_counters_saves();

-- Recompute every existing counter so the numbers are correct immediately.
update public.posts p
   set comment_count = (select count(*) from public.comments c where c.post_id = p.id and c.hidden = false),
       like_count = (select count(*) from public.likes l where l.target_type = 'post' and l.target_id = p.id),
       save_count = (select count(*) from public.saved_items s where s.target_type = 'post' and s.target_id = p.id);

-- ────────────────────────────────────────────────────────────────────────────
-- 2. COMMENTS — authors may delete their own; only admins may un-hide
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "comments_delete_author" on public.comments;
create policy "comments_delete_author" on public.comments
  for delete using (author_id = auth.uid() or public.is_admin());

create or replace function public.guard_comment_hidden()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- An author may hide their own comment, but must never be able to un-hide a
  -- comment a moderator hid.
  if old.hidden = true and new.hidden = false and not public.is_admin() then
    raise exception 'not_allowed';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_comment_hidden on public.comments;
create trigger trg_guard_comment_hidden
  before update on public.comments
  for each row execute function public.guard_comment_hidden();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. REVIEWS — integrity, moderation, and a real reputation aggregate
-- ────────────────────────────────────────────────────────────────────────────

-- Remove duplicate reviews (the same reviewer reviewing the same person more
-- than once) keeping the earliest, so the uniqueness guarantee below can be
-- established on databases that already contain abuse.
delete from public.reviews a
 using public.reviews b
 where a.author_id = b.author_id
   and a.subject_id = b.subject_id
   and (a.created_at > b.created_at
        or (a.created_at = b.created_at and a.id > b.id));

create unique index if not exists reviews_author_subject_idx
  on public.reviews (author_id, subject_id);

-- No self-reviews. NOT VALID so pre-existing rows are preserved rather than
-- deleted, while every new write is checked.
alter table public.reviews drop constraint if exists reviews_no_self;
alter table public.reviews
  add constraint reviews_no_self check (subject_id <> author_id) not valid;

-- Post-moderated: publish on submit, Nate hides/restores/removes afterwards.
alter table public.reviews alter column status set default 'visible';

-- ── RLS ─────────────────────────────────────────────────────────────────────

-- The author, the subject (so a breeder can see reviews about themselves), and
-- admins can always read; everyone else sees published reviews.
drop policy if exists "reviews_select_visible" on public.reviews;
create policy "reviews_select_visible" on public.reviews
  for select using (
    status = 'visible'
    or author_id = auth.uid()
    or subject_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "reviews_insert_author" on public.reviews;
create policy "reviews_insert_author" on public.reviews
  for insert with check (
    author_id = auth.uid()
    and subject_id <> auth.uid()
    and (status = 'visible' or public.is_admin())
  );

-- A reviewer may correct their own review. Status is frozen by the trigger
-- below, so they cannot self-publish a hidden review.
drop policy if exists "reviews_update_author" on public.reviews;
create policy "reviews_update_author" on public.reviews
  for update using (author_id = auth.uid())
  with check (author_id = auth.uid());

-- Admin moderation (hide / restore / remove).
drop policy if exists "reviews_moderate_admin" on public.reviews;
create policy "reviews_moderate_admin" on public.reviews
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "reviews_delete_admin" on public.reviews;
create policy "reviews_delete_admin" on public.reviews
  for delete using (public.is_admin());

-- Neither the reviewer nor the reviewed party may delete a review. The absence
-- of a delete policy for them is the enforcement: a Breeder cannot remove a
-- legitimate negative review they dislike, only an admin can.

create or replace function public.guard_review_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return new;
  end if;
  if new.status is distinct from old.status then
    raise exception 'not_allowed';
  end if;
  if new.subject_id is distinct from old.subject_id
     or new.author_id is distinct from old.author_id
     or new.verified_interaction is distinct from old.verified_interaction then
    raise exception 'not_allowed';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_review_update on public.reviews;
create trigger trg_guard_review_update
  before update on public.reviews
  for each row execute function public.guard_review_update();

-- ── Verified-interaction flag (server-computed, never client-supplied) ──────

create or replace function public.has_breedhub_interaction(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    -- They have exchanged messages.
    exists (
      select 1
      from public.conversations c
      join public.conversation_participants x on x.conversation_id = c.id and x.user_id = p_a
      join public.conversation_participants y on y.conversation_id = c.id and y.user_id = p_b
    )
    -- Or p_a transacted against one of p_b's listings.
    or exists (
      select 1
      from public.transactions t
      join public.marketplace_listings l on l.id = t.listing_id
      where t.buyer_id = p_a and l.breeder_id = p_b
    )
    -- Or they have a breeding inquiry between them.
    or exists (
      select 1 from public.breeding_inquiries bi
      where (bi.requesting_breeder_id = p_a and bi.receiving_breeder_id = p_b)
         or (bi.requesting_breeder_id = p_b and bi.receiving_breeder_id = p_a)
    );
$$;

grant execute on function public.has_breedhub_interaction(uuid, uuid) to authenticated;

create or replace function public.trg_review_set_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Clients cannot claim a "verified" badge; the backend decides.
  new.verified_interaction := public.has_breedhub_interaction(new.author_id, new.subject_id);
  return new;
end $$;

drop trigger if exists trg_review_set_verification on public.reviews;
create trigger trg_review_set_verification
  before insert on public.reviews
  for each row execute function public.trg_review_set_verification();

-- Notify the reviewed party so the notification centre (every client) surfaces
-- it exactly once.
create or replace function public.trg_notify_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.create_notification(
    new.subject_id,
    'review',
    'You received a new review',
    left(new.text, 160),
    '/users/' || new.subject_id,
    new.author_id,
    jsonb_build_object('review_id', new.id, 'rating', new.rating)
  );
  return new;
end $$;

drop trigger if exists trg_notify_review on public.reviews;
create trigger trg_notify_review
  after insert on public.reviews
  for each row execute function public.trg_notify_review();

-- ── Reputation aggregate (one call for the profile header) ──────────────────

create or replace function public.user_reputation(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'user_id', p_user_id,
    'count', count(*)::int,
    'average', coalesce(round(avg(r.rating)::numeric, 2), 0),
    'distribution', coalesce((
      select jsonb_object_agg(d.rating::text, d.n)
      from (
        select rating, count(*)::int as n
        from public.reviews
        where subject_id = p_user_id and status = 'visible'
        group by rating
      ) d
    ), '{}'::jsonb)
  )
  from public.reviews r
  where r.subject_id = p_user_id and r.status = 'visible';
$$;

grant execute on function public.user_reputation(uuid) to authenticated;
grant execute on function public.user_reputation(uuid) to anon;
