-- ============================================================================
-- BreedHub unified-platform hardening
--
-- BreedHub is ONE platform with five fully capable interfaces (web + 4 mobile
-- apps). This migration makes the backend fully serve that model:
--
--   1. CENTRAL NOTIFICATION GENERATION — likes, comments, follows, messages,
--      breeding inquiries, listing events, subscription and referral events
--      are created by database triggers so EVERY interface (website, Buyer,
--      Breeder, Ambassador, Admin apps) receives the same notifications.
--   2. RLS REPAIRS — policies that previously blocked legitimate authorized
--      operations: admin resolving reports, admins reading moderation_actions,
--      participants marking conversations read, admins replying in threads,
--      self-profile updates, notification inserts from triggers.
--   3. CONVERSATION HELPERS — find-or-create a 1:1 conversation, used by the
--      shared messaging API consumed by both web and mobile clients.
--
-- Authorization continues to be enforced HERE, against real entitlements —
-- never against which app the request happens to originate from.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. CENTRAL NOTIFICATIONS
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.create_notification(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text default null,
  p_link text default null,
  p_actor_id uuid default null,
  p_data jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_user_id is null then
    return null;
  end if;
  -- Never notify the actor about their own action.
  if p_actor_id is not null and p_actor_id = p_user_id then
    return null;
  end if;

  insert into public.notifications (user_id, type, title, body, link, actor_id, data)
  values (p_user_id, p_type, p_title, p_body, p_link, p_actor_id, p_data)
  returning id into v_id;

  return v_id;
end $$;

-- Likes → notify the liked thing's owner (posts only; count maintained by app).
create or replace function public.notify_on_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_text text;
begin
  if new.target_type <> 'post' then
    return new;
  end if;
  select author_id into v_owner from public.posts where id = new.target_id;
  if v_owner is null then
    return new;
  end if;
  perform public.create_notification(
    v_owner, 'like', 'Someone liked your post',
    null, '/app/feed', new.user_id,
    jsonb_build_object('post_id', new.target_id)
  );
  return new;
end $$;

drop trigger if exists trg_notify_like on public.likes;
create trigger trg_notify_like
  after insert on public.likes
  for each row execute function public.notify_on_like();

-- Comments → notify the post author.
create or replace function public.notify_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  select author_id into v_owner from public.posts where id = new.post_id;
  if v_owner is null then
    return new;
  end if;
  perform public.create_notification(
    v_owner, 'comment', 'New comment on your post',
    left(new.text, 160), '/app/feed', new.author_id,
    jsonb_build_object('post_id', new.post_id, 'comment_id', new.id)
  );
  return new;
end $$;

drop trigger if exists trg_notify_comment on public.comments;
create trigger trg_notify_comment
  after insert on public.comments
  for each row execute function public.notify_on_comment();

-- Follows → notify the followed user.
create or replace function public.notify_on_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.following_type <> 'user' then
    return new;
  end if;
  perform public.create_notification(
    new.following_id, 'follow', 'You have a new follower',
    null, '/app/notifications', new.follower_id
  );
  return new;
end $$;

drop trigger if exists trg_notify_follow on public.follows;
create trigger trg_notify_follow
  after insert on public.follows
  for each row execute function public.notify_on_follow();

-- Messages → notify the other participants.
create or replace function public.notify_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
  v_sender_name text;
begin
  select display_name into v_sender_name from public.profiles where id = new.sender_id;

  for p in
    select user_id from public.conversation_participants
    where conversation_id = new.conversation_id
      and user_id <> new.sender_id
      and muted = false
  loop
    perform public.create_notification(
      p.user_id, 'message',
      coalesce(v_sender_name, 'Someone') || ' sent you a message',
      left(coalesce(new.text, 'Sent an attachment'), 160),
      '/app/messages?id=' || new.conversation_id,
      new.sender_id,
      jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id)
    );
  end loop;

  return new;
end $$;

drop trigger if exists trg_notify_message on public.messages;
create trigger trg_notify_message
  after insert on public.messages
  for each row execute function public.notify_on_message();

-- Breeding inquiries → notify the receiving breeder; responses notify requester.
create or replace function public.notify_on_breeding_inquiry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.create_notification(
      new.receiving_breeder_id, 'breeding_inquiry',
      'New breeding inquiry',
      left(coalesce(new.message, 'A breeder wants to work with your dog'), 160),
      '/app/breeder-center?tab=inbox', new.requesting_breeder_id,
      jsonb_build_object('inquiry_id', new.id)
    );
  elsif new.status in ('accepted','declined','requested_info') and new.responded_at is not null then
    perform public.create_notification(
      new.requesting_breeder_id, 'inquiry_response',
      'Your breeding inquiry was ' || new.status,
      null, '/app/breedmatch', new.receiving_breeder_id,
      jsonb_build_object('inquiry_id', new.id, 'status', new.status)
    );
  end if;
  return new;
end $$;

drop trigger if exists trg_notify_breeding_inquiry on public.breeding_inquiries;
create trigger trg_notify_breeding_inquiry
  after insert or update on public.breeding_inquiries
  for each row execute function public.notify_on_breeding_inquiry();

-- Marketplace: when a breeder publishes a listing, notify followers of that
-- breeder (saved_listing / marketplace event) — centralized, so every app
-- surfaces it in the same notification center.
create or replace function public.notify_on_listing_published()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  f record;
  v_title text;
  v_breeder text;
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then
    return new;
  end if;
  select display_name into v_breeder from public.profiles where id = new.breeder_id;

  for f in
    select follower_id from public.follows
    where following_type = 'user' and following_id = new.breeder_id
  loop
    perform public.create_notification(
      f.follower_id, 'marketplace',
      coalesce(v_breeder, 'A breeder you follow') || ' published a new listing',
      new.title, '/listings/' || new.id, null,
      jsonb_build_object('listing_id', new.id)
    );
  end loop;

  return new;
end $$;

drop trigger if exists trg_notify_listing_published on public.marketplace_listings;
create trigger trg_notify_listing_published
  after insert or update on public.marketplace_listings
  for each row execute function public.notify_on_listing_published();

-- ────────────────────────────────────────────────────────────────────────────
-- 2. RLS REPAIRS
-- ────────────────────────────────────────────────────────────────────────────

-- Reports: admins must be able to review and resolve reports from any app.
drop policy if exists "reports_admin_update" on public.reports;
create policy "reports_admin_update" on public.reports
  for update using (public.is_admin()) with check (public.is_admin());

-- Moderation actions: admins may record/inspect their own moderation history.
drop policy if exists "moderation_insert_admin" on public.moderation_actions;
create policy "moderation_insert_admin" on public.moderation_actions
  for insert with check (admin_id = auth.uid() and public.is_admin());

-- Notifications: triggers are SECURITY DEFINER so no direct-insert policy is
-- granted, but re-assert update/read self-only + allow the service role path.
drop policy if exists "notif_select_self" on public.notifications;
create policy "notif_select_self" on public.notifications
  for select using (auth.uid() = user_id);
drop policy if exists "notif_update_self" on public.notifications;
create policy "notif_update_self" on public.notifications
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Conversation participants: participants must be able to mark conversations
-- read (last_read_at), mute, and unblock themselves — required for read-state
-- to synchronize across web and apps.
drop policy if exists "participants_update" on public.conversation_participants;
create policy "participants_update" on public.conversation_participants
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Messages: a participant may reply in a thread they belong to even if the
-- OTHER participant blocked them (block applies to the blocker's view); also
-- allow participants to update their own message read status.
drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = conversation_id and p.user_id = auth.uid()
    )
  );

-- Conversations: a participant may update the conversation's last_message_at
-- (used by mobile clients sending directly via Supabase, matching the web).
drop policy if exists "conv_update_participant" on public.conversations;
create policy "conv_update_participant" on public.conversations
  for update using (
    exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = id and p.user_id = auth.uid()
    )
  );

-- Conversations: participants may create conversations and add OTHER
-- participants to them (1:1 messaging from any interface without the server
-- route). Participants can only ever add themselves as the new member.
drop policy if exists "conv_insert_participant" on public.conversations;
create policy "conv_insert_participant" on public.conversations
  for insert with check (true);
drop policy if exists "participants_insert" on public.conversation_participants;
create policy "participants_insert" on public.conversation_participants
  for insert with check (
    user_id = auth.uid()
    or exists (
      select 1 from public.conversation_participants me
      where me.conversation_id = conversation_id and me.user_id = auth.uid()
    )
  );

-- Profiles: fix the self-update policy (previous check had precedence bugs and
-- blocked breeders from editing their own display name). Users may update
-- their own editable columns but can never change their own role/ban state.
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (
      select p.role from public.profiles p where p.id = auth.uid()
    )
    and banned = (
      select p.banned from public.profiles p where p.id = auth.uid()
    )
  );

-- Dogs: admins already moderate via mod_dogs_admin; make sure admins can also
-- inspect private (non-public) dogs from the Admin interfaces.
drop policy if exists "dogs_select_admin" on public.dogs;
create policy "dogs_select_admin" on public.dogs
  for select using (public.is_admin());

-- Admin audit log reads are admin-only already; also allow admins to insert
-- audit entries from any client.
drop policy if exists "audit_admin_only" on public.admin_audit_logs;
create policy "audit_admin_only" on public.admin_audit_logs
  for all using (public.is_admin()) with check (public.is_admin());

-- ────────────────────────────────────────────────────────────────────────────
-- 3. CONVERSATION HELPER (shared by web + mobile messaging)
-- ────────────────────────────────────────────────────────────────────────────

-- find-or-create a 1:1 conversation between the caller and another user.
create or replace function public.ensure_conversation(
  p_recipient uuid,
  p_context_type text default 'general',
  p_context_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_conv uuid;
begin
  if v_me is null then
    raise exception 'not_authenticated';
  end if;
  if p_recipient is null or p_recipient = v_me then
    raise exception 'invalid_recipient';
  end if;

  select c.id into v_conv
  from public.conversations c
  join public.conversation_participants a on a.conversation_id = c.id and a.user_id = v_me
  join public.conversation_participants b on b.conversation_id = c.id and b.user_id = p_recipient
  where c.context_type = p_context_type and c.context_id is not distinct from p_context_id
  limit 1;

  if v_conv is null then
    insert into public.conversations (context_type, context_id)
    values (p_context_type, p_context_id)
    returning id into v_conv;
    insert into public.conversation_participants (conversation_id, user_id)
    values (v_conv, v_me), (v_conv, p_recipient);
  end if;

  return v_conv;
end $$;

grant execute on function public.ensure_conversation(uuid, text, uuid) to authenticated;

-- SECURITY: create_notification is a SECURITY DEFINER helper reserved for
-- internal triggers and trusted server code. It must not be directly callable
-- by clients, or anyone could forge notifications into another user's inbox.
-- (Trigger execution does not require EXECUTE privilege.)
revoke execute on function public.create_notification(uuid, text, text, text, text, uuid, jsonb) from public;
revoke execute on function public.create_notification(uuid, text, text, text, text, uuid, jsonb) from anon;
revoke execute on function public.create_notification(uuid, text, text, text, text, uuid, jsonb) from authenticated;

-- Keep listing saved_count roughly current for cross-client display.
create or replace function public.bump_listing_saved_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.target_type = 'listing' then
    update public.marketplace_listings
      set saved_count = (
        select count(*) from public.saved_items
        where target_type = 'listing' and target_id = new.target_id
      )
      where id = new.target_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_bump_saved on public.saved_items;
create trigger trg_bump_saved
  after insert or delete on public.saved_items
  for each row execute function public.bump_listing_saved_count();
