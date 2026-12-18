-- ============================================================================
-- BreedHub — unified messaging + inquiry workflow (web ⇄ mobile)
--
-- PROBLEMS THIS FIXES
--
--   1. THERE WAS NO BUYER INQUIRY AT ALL.
--      `breeding_inquiries` is breeder-to-breeder (BreedMatch: "your stud for
--      my dam"). A buyer clicking "Ask about this puppy" on a listing could
--      only open a chat — no structured inquiry, no pipeline for the breeder,
--      no status the buyer could see. `marketplace_inquiries` is that missing
--      half of the workflow, and it writes into the SAME messaging system
--      (each inquiry is linked to a canonical conversation), so the we bsite
--      and all four apps see one inquiry and one thread.
--
--   2. THE WEBSITE AND MOBILE CREATED DIFFERENT THREADS.
--      The web `/api/messages` route scanned the 50 oldest conversations and
--      matched only on `context_type`, ignoring `context_id`; mobile called
--      `ensure_conversation`, which matches on `context_type` AND `context_id`.
--      A buyer contacting a breeder from the website and then from the app
--      ended up with two threads for the same person. Every client now goes
--      through `ensure_conversation`, which is extended below so a general
--      message reuses an existing thread instead of spawning a new one.
--
--   3. READ STATE WAS NEVER WRITTEN.
--      `conversation_participants.last_read_at` existed and an UPDATE policy
--      was added for it, but no screen ever wrote it and `messages` has no
--      UPDATE policy for clients at all — so unread badges were impossible.
--      Read state is now written by SECURITY DEFINER RPCs that verify the
--      caller is a participant, never by the client directly.
--
--   4. AN INQUIRY OWNER COULD REWRITE THE OTHER SIDE'S RECORD.
--      `bi_update_involved` let the REQUESTING breeder update the inquiry row,
--      including `status` — a requester could mark their own request "accepted"
--      or repoint `receiving_breeder_id` at someone else. Guard triggers below
--      make each side authoritative over only its own half.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. MARKETPLACE INQUIRIES (buyer → breeder)
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.marketplace_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  breeder_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid references public.marketplace_listings(id) on delete set null,
  dog_id uuid references public.dogs(id) on delete set null,
  litter_id uuid references public.litters(id) on delete set null,
  message text not null,
  phone text,
  status text not null default 'new' check (status in
    ('new','reviewing','contacted','approved','declined','reserved','completed','withdrawn')),
  breeder_note text,
  responded_at timestamptz,
  conversation_id uuid references public.conversations(id) on delete set null
);

drop trigger if exists trg_marketplace_inquiries_updated on public.marketplace_inquiries;
create trigger trg_marketplace_inquiries_updated
  before update on public.marketplace_inquiries
  for each row execute function set_updated_at();

create index if not exists idx_marketplace_inquiries_breeder
  on public.marketplace_inquiries(breeder_id, status, created_at desc);
create index if not exists idx_marketplace_inquiries_buyer
  on public.marketplace_inquiries(buyer_id, created_at desc);
create index if not exists idx_marketplace_inquiries_listing
  on public.marketplace_inquiries(listing_id);
create index if not exists idx_marketplace_inquiries_conversation
  on public.marketplace_inquiries(conversation_id);

alter table public.marketplace_inquiries enable row level security;

-- Both sides can read the inquiry; nobody else can.
drop policy if exists "mi_select_involved" on public.marketplace_inquiries;
create policy "mi_select_involved" on public.marketplace_inquiries
  for select using (
    buyer_id = auth.uid() or breeder_id = auth.uid() or public.is_admin()
  );

-- The buyer creates the inquiry, and only in its opening state. Status,
-- `breeder_note`, `responded_at`, and `conversation_id` are server-owned.
drop policy if exists "mi_insert_buyer" on public.marketplace_inquiries;
create policy "mi_insert_buyer" on public.marketplace_inquiries
  for insert with check (
    buyer_id = auth.uid()
    and breeder_id <> auth.uid()
    and status = 'new'
    and responded_at is null
    and breeder_note is null
  );

-- The breeder owns the pipeline; the buyer may withdraw. The guard trigger
-- below narrows what each side may actually change on the row.
drop policy if exists "mi_update_involved" on public.marketplace_inquiries;
create policy "mi_update_involved" on public.marketplace_inquiries
  for update using (
    buyer_id = auth.uid() or breeder_id = auth.uid() or public.is_admin()
  ) with check (
    buyer_id = auth.uid() or breeder_id = auth.uid() or public.is_admin()
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 2. INQUIRY GUARDS — each side is authoritative over only its own half
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.guard_marketplace_inquiry_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  -- Service-role/server writes (Admin routes, migration backfills) and admins
  -- are not constrained by the participant halves.
  if v_uid is null or public.is_admin() then
    return new;
  end if;

  if v_uid = old.breeder_id then
    -- A breeder can never rewrite what the buyer asked for.
    if new.buyer_id <> old.buyer_id
       or new.breeder_id <> old.breeder_id
       or new.listing_id is distinct from old.listing_id
       or new.dog_id is distinct from old.dog_id
       or new.litter_id is distinct from old.litter_id
       or new.message <> old.message
       or new.phone is distinct from old.phone
       or new.conversation_id is distinct from old.conversation_id then
      raise exception 'marketplace_inquiry_immutable_fields';
    end if;
    if new.status not in
      ('new','reviewing','contacted','approved','declined','reserved','completed') then
      raise exception 'marketplace_inquiry_invalid_status';
    end if;
    -- The response timestamp is server-authoritative, never client-supplied.
    if new.status <> old.status and new.status <> 'new' and new.responded_at is null then
      new.responded_at := now();
    end if;
    return new;
  end if;

  if v_uid = old.buyer_id then
    -- The buyer may withdraw, or leave the row untouched. Nothing else.
    if new.status <> old.status and new.status <> 'withdrawn' then
      raise exception 'marketplace_inquiry_buyer_may_only_withdraw';
    end if;
    if new.buyer_id <> old.buyer_id
       or new.breeder_id <> old.breeder_id
       or new.listing_id is distinct from old.listing_id
       or new.dog_id is distinct from old.dog_id
       or new.litter_id is distinct from old.litter_id
       or new.message <> old.message
       or new.phone is distinct from old.phone
       or new.breeder_note is distinct from old.breeder_note
       or new.responded_at is distinct from old.responded_at
       or new.conversation_id is distinct from old.conversation_id then
      raise exception 'marketplace_inquiry_immutable_fields';
    end if;
    return new;
  end if;

  raise exception 'marketplace_inquiry_not_permitted';
end $$;

drop trigger if exists trg_guard_marketplace_inquiry on public.marketplace_inquiries;
create trigger trg_guard_marketplace_inquiry
  before update on public.marketplace_inquiries
  for each row execute function public.guard_marketplace_inquiry_update();

-- Breeding inquiries: the receiving breeder owns the decision; the requester
-- may only withdraw. (Previously either side could rewrite the whole row.)
create or replace function public.guard_breeding_inquiry_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or public.is_admin() then
    return new;
  end if;

  if v_uid = old.receiving_breeder_id then
    if new.requesting_breeder_id <> old.requesting_breeder_id
       or new.receiving_breeder_id <> old.receiving_breeder_id
       or new.requesting_dog_id is distinct from old.requesting_dog_id
       or new.proposed_dog_id is distinct from old.proposed_dog_id then
      raise exception 'breeding_inquiry_immutable_fields';
    end if;
    if new.status not in
      ('pending','accepted','declined','requested_info','conversation','completed') then
      raise exception 'breeding_inquiry_invalid_status';
    end if;
    if new.status <> old.status and new.status <> 'pending' and new.responded_at is null then
      new.responded_at := now();
    end if;
    return new;
  end if;

  if v_uid = old.requesting_breeder_id then
    if new.status <> old.status and new.status <> 'withdrawn' then
      raise exception 'breeding_inquiry_requester_may_only_withdraw';
    end if;
    if new.receiving_breeder_id <> old.receiving_breeder_id
       or new.responded_at is distinct from old.responded_at then
      raise exception 'breeding_inquiry_immutable_fields';
    end if;
    return new;
  end if;

  raise exception 'breeding_inquiry_not_permitted';
end $$;

drop trigger if exists trg_guard_breeding_inquiry on public.breeding_inquiries;
create trigger trg_guard_breeding_inquiry
  before update on public.breeding_inquiries
  for each row execute function public.guard_breeding_inquiry_update();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. INQUIRIES WRITE INTO THE SAME MESSAGING SYSTEM
--    Every inquiry is automatically linked to the canonical conversation about
--    its listing / dog, so the breeder can reply in the thread the inquiry came
--    from and the buyer already has somewhere to talk. The client never
--    supplies `conversation_id`.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.link_marketplace_inquiry_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_context_type text;
  v_context_id uuid;
  v_conv uuid;
begin
  -- `conversation_id` is server-owned; ignore anything the client sent.
  new.conversation_id := null;

  if auth.uid() is null then
    -- Service-role/server insert (Admin tooling, backfills): no auth context,
    -- so `ensure_conversation` cannot resolve participants.
    return new;
  end if;

  if new.listing_id is not null then
    v_context_type := 'listing';
    v_context_id := new.listing_id;
  elsif new.dog_id is not null then
    v_context_type := 'dog';
    v_context_id := new.dog_id;
  else
    v_context_type := 'general';
    v_context_id := null;
  end if;

  v_conv := public.ensure_conversation(new.breeder_id, v_context_type, v_context_id);
  new.conversation_id := v_conv;

  -- Surface the thread in both inboxes immediately.
  update public.conversations
     set last_message_at = now(), updated_at = now()
   where id = v_conv;

  return new;
end $$;

drop trigger if exists trg_link_marketplace_inquiry on public.marketplace_inquiries;
create trigger trg_link_marketplace_inquiry
  before insert on public.marketplace_inquiries
  for each row execute function public.link_marketplace_inquiry_conversation();

-- ────────────────────────────────────────────────────────────────────────────
-- 4. NOTIFICATIONS — one per event, to the right side
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_on_marketplace_inquiry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_label text;
begin
  if tg_op = 'INSERT' then
    select display_name into v_name from public.profiles where id = new.buyer_id;
    perform public.create_notification(
      new.breeder_id, 'marketplace',
      coalesce(v_name, 'A buyer') || ' sent you an inquiry',
      left(new.message, 160),
      '/app/breeder-center?tab=inbox', new.buyer_id,
      jsonb_build_object(
        'inquiry_id', new.id,
        'listing_id', new.listing_id,
        'dog_id', new.dog_id,
        'litter_id', new.litter_id
      )
    );
    return new;
  end if;

  if new.status is distinct from old.status then
    v_label := replace(new.status, '_', ' ');
    if auth.uid() = new.buyer_id then
      -- The buyer withdrew — tell the breeder.
      select display_name into v_name from public.profiles where id = new.buyer_id;
      perform public.create_notification(
        new.breeder_id, 'marketplace',
        coalesce(v_name, 'A buyer') || ' withdrew an inquiry',
        null, '/app/breeder-center?tab=inbox', new.buyer_id,
        jsonb_build_object('inquiry_id', new.id, 'status', new.status)
      );
    else
      -- The breeder moved the inquiry along — tell the buyer.
      perform public.create_notification(
        new.buyer_id, 'inquiry_response',
        'Your inquiry is now ' || v_label,
        nullif(left(coalesce(new.breeder_note, ''), 160), ''),
        '/app/inquiries', old.breeder_id,
        jsonb_build_object('inquiry_id', new.id, 'status', new.status)
      );
    end if;
  end if;

  return new;
end $$;

drop trigger if exists trg_notify_marketplace_inquiry on public.marketplace_inquiries;
create trigger trg_notify_marketplace_inquiry
  after insert or update on public.marketplace_inquiries
  for each row execute function public.notify_on_marketplace_inquiry();

-- ────────────────────────────────────────────────────────────────────────────
-- 5. ONE CONVERSATION RESOLVER FOR EVERY CLIENT
--    Adds the missing fallback: a general message reuses the most recent
--    existing thread with that person instead of creating a duplicate inbox.
-- ────────────────────────────────────────────────────────────────────────────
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
  v_context text := coalesce(nullif(p_context_type, ''), 'general');
begin
  if v_me is null then
    raise exception 'not_authenticated';
  end if;
  if p_recipient is null or p_recipient = v_me then
    raise exception 'invalid_recipient';
  end if;
  if not exists (select 1 from public.profiles where id = p_recipient) then
    raise exception 'recipient_not_found';
  end if;

  -- 1. The exact thread for this context. A conversation about listing A stays
  --    a different thread from one about listing B so the marketplace context
  --    survives, which is what the marketplace UI promises the user.
  select c.id into v_conv
  from public.conversations c
  join public.conversation_participants a
    on a.conversation_id = c.id and a.user_id = v_me
  join public.conversation_participants b
    on b.conversation_id = c.id and b.user_id = p_recipient
  where c.context_type = v_context
    and c.context_id is not distinct from p_context_id
  limit 1;

  -- 2. A general message must not spawn a second thread with someone the caller
  --    already has a conversation with — that is the duplicate-inbox bug.
  if v_conv is null and v_context = 'general' then
    select c.id into v_conv
    from public.conversations c
    join public.conversation_participants a
      on a.conversation_id = c.id and a.user_id = v_me
    join public.conversation_participants b
      on b.conversation_id = c.id and b.user_id = p_recipient
    order by coalesce(c.last_message_at, c.created_at) desc
    limit 1;
  end if;

  if v_conv is null then
    insert into public.conversations (context_type, context_id)
    values (v_context, p_context_id)
    returning id into v_conv;
    insert into public.conversation_participants (conversation_id, user_id)
    values (v_conv, v_me), (v_conv, p_recipient);
  end if;

  return v_conv;
end $$;

grant execute on function public.ensure_conversation(uuid, text, uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 5b. `conversations.last_message_at` is maintained by the database
--     Previously each client updated it after inserting a message, and the
--     mobile chat screen forgot to — so recent threads sank to the bottom of
--     the inbox. The database owns it now, so every interface agrees.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.touch_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at timestamptz;
begin
  v_at := coalesce(new.created_at, now());
  update public.conversations c
     set last_message_at = greatest(coalesce(c.last_message_at, v_at), v_at),
         updated_at = now()
   where c.id = new.conversation_id;
  return new;
end $$;

drop trigger if exists trg_touch_conversation_on_message on public.messages;
create trigger trg_touch_conversation_on_message
  after insert on public.messages
  for each row execute function public.touch_conversation_on_message();

-- ────────────────────────────────────────────────────────────────────────────
-- 6. READ STATE — server-side only
--    `messages` has no client UPDATE policy, so the client cannot fake a read
--    receipt; these RPCs verify the caller is a participant first.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.mark_conversation_read(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'not_authenticated';
  end if;

  update public.conversation_participants
     set last_read_at = now()
   where conversation_id = p_conversation and user_id = v_me;

  if not found then
    raise exception 'not_a_participant';
  end if;

  update public.messages
     set status = 'read'
   where conversation_id = p_conversation
     and sender_id <> v_me
     and status <> 'read';
end $$;

-- Unread counts for every conversation the caller takes part in. Used by the
-- website and all four apps so badges agree everywhere.
create or replace function public.unread_conversation_counts()
returns table (conversation_id uuid, unread integer, last_read_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.conversation_id,
    coalesce((
      select count(*)
      from public.messages m
      where m.conversation_id = p.conversation_id
        and m.sender_id <> p.user_id
        and m.hidden = false
        and (p.last_read_at is null or m.created_at > p.last_read_at)
    ), 0)::integer as unread,
    p.last_read_at
  from public.conversation_participants p
  where p.user_id = auth.uid();
$$;

grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.unread_conversation_counts() to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Re-derive the inquiry-state regression check for the security suite
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.audit_inquiry_guardrails()
returns table (check_name text, ok boolean)
language sql
stable
security definer
set search_path = public
as $$
  select 'marketplace_inquiries_has_guard'::text,
         exists (
           select 1 from pg_trigger
           where tgname = 'trg_guard_marketplace_inquiry' and not tgisinternal
         )
  union all
  select 'breeding_inquiries_has_guard'::text,
         exists (
           select 1 from pg_trigger
           where tgname = 'trg_guard_breeding_inquiry' and not tgisinternal
         )
  union all
  select 'marketplace_inquiries_rls_enabled'::text,
         (select relrowsecurity from pg_class where relname = 'marketplace_inquiries')
  union all
  select 'marketplace_inquiries_has_insert_policy'::text,
         exists (
           select 1 from pg_policies
           where schemaname = 'public' and tablename = 'marketplace_inquiries'
             and cmd = 'INSERT'
         );
$$;

grant execute on function public.audit_inquiry_guardrails() to authenticated;

notify pgrst, 'reload schema';
