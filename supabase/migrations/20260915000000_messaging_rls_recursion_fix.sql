-- ============================================================================
-- BreedHub — messaging RLS: infinite recursion + cross-conversation leak
--
-- PROBLEM
--   Every messaging policy correlated its participant subquery with an
--   UNQUALIFIED `conversation_id`:
--
--     create policy "participants_select" on public.conversation_participants
--       for select using (
--         exists (select 1 from public.conversation_participants me
--                 where me.conversation_id = conversation_id
--                   and me.user_id = auth.uid())
--       );
--
--   `conversation_id` exists on BOTH the outer row and the inner alias, so
--   Postgres binds it to the INNER one. The predicate collapses to
--   `me.conversation_id = me.conversation_id` — a tautology — and the policy
--   degenerates into "is the caller a participant of ANY conversation at all".
--   That produced two distinct production failures:
--
--   1. INFINITE RECURSION. `participants_select` evaluates a subquery against
--      the very table whose policy is being evaluated, so Postgres aborts with
--      `infinite recursion detected in policy for relation
--      "conversation_participants"`. Every direct client read or write of a
--      conversation fails — the web and both mobile Messaging screens, and
--      sending a message, were entirely non-functional.
--
--   2. CROSS-CONVERSATION LEAK. The same tautology in `messages_select` meant a
--      member of a single thread could read the messages of EVERY thread on the
--      platform, and `messages_insert` let them post into any of them. Private
--      conversations were not private.
--
-- WHY SECURITY DEFINER HELPERS
--   A policy on table T cannot query T: the subquery re-invokes T's policy and
--   recurses. The supported escape is a SECURITY DEFINER function. It runs as
--   its owner (postgres, the table owner), and Postgres skips RLS for the
--   owner because `relforcerowsecurity` is false — so the lookup inside the
--   helper does not re-enter the policy that called it.
--
--   Both helpers derive the caller from `auth.uid()` themselves instead of
--   accepting a user id. A helper that took `p_user uuid` would let any client
--   ask "is user X in conversation Y?" and enumerate other members' threads.
--
-- The predicate in each policy is now the intended one: "the CALLER is a
-- participant of THIS row's conversation".
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Membership helpers
-- ────────────────────────────────────────────────────────────────────────────

-- Is the caller a participant of this conversation?
create or replace function public.is_conversation_participant(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_participants p
    where p.conversation_id = p_conversation
      and p.user_id = auth.uid()
  );
$$;

-- May the caller add themselves to this conversation? True when the thread is
-- still empty (they are the creator) or they already belong to it. A second
-- member is added by `ensure_conversation`, which is SECURITY DEFINER and not
-- subject to this policy.
create or replace function public.can_join_conversation(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_conversation_participant(p_conversation)
    or not exists (
      select 1
      from public.conversation_participants p
      where p.conversation_id = p_conversation
    );
$$;

-- Client roles may evaluate membership for themselves; `anon` may not (the
-- helpers would be useless to it — they only ever answer about auth.uid()).
revoke execute on function public.is_conversation_participant(uuid) from anon;
revoke execute on function public.can_join_conversation(uuid) from anon;
grant execute on function public.is_conversation_participant(uuid) to authenticated;
grant execute on function public.can_join_conversation(uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. conversation_participants
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "participants_select" on public.conversation_participants;
create policy "participants_select" on public.conversation_participants
  for select using (public.is_conversation_participant(conversation_id));

-- You may add yourself to a thread you are in or one that is still empty.
drop policy if exists "participants_insert" on public.conversation_participants;
create policy "participants_insert" on public.conversation_participants
  for insert with check (
    user_id = auth.uid()
    and public.can_join_conversation(conversation_id)
  );

-- Read state, mute and block remain self-only (unchanged in intent).
drop policy if exists "participants_update" on public.conversation_participants;
create policy "participants_update" on public.conversation_participants
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────────────────────
-- 3. conversations
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "conv_select_participant" on public.conversations;
create policy "conv_select_participant" on public.conversations
  for select using (public.is_conversation_participant(id));

-- A signed-in member may open a thread row; the participant policies above
-- decide who can see or join it.
drop policy if exists "conv_insert_participant" on public.conversations;
create policy "conv_insert_participant" on public.conversations
  for insert with check (auth.uid() is not null);

-- last_message_at is stamped by a trigger, but mobile clients update the thread
-- row directly when sending, matching the web.
drop policy if exists "conv_update_participant" on public.conversations;
create policy "conv_update_participant" on public.conversations
  for update using (public.is_conversation_participant(id))
  with check (public.is_conversation_participant(id));

-- ────────────────────────────────────────────────────────────────────────────
-- 4. messages — the leak
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "messages_select" on public.messages;
create policy "messages_select" on public.messages
  for select using (public.is_conversation_participant(conversation_id));

drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and public.is_conversation_participant(conversation_id)
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Regression check
--    Lists any messaging policy whose predicate is not built on the
--    membership helper — i.e. the shape that caused the recursion. The test
--    suite asserts this stays empty.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.audit_messaging_policies()
returns table (table_name text, policy_name text, reason text)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.tablename::text,
    p.policyname::text,
    'predicate is not built on the membership helper'::text
  from pg_policies p
  where p.schemaname = 'public'
    and p.tablename in ('conversations', 'conversation_participants', 'messages')
    and p.cmd in ('SELECT', 'INSERT', 'UPDATE')
    -- The self-only update policy and the "any signed-in member" insert policy
    -- are deliberately not membership-scoped.
    and p.policyname not in ('participants_update', 'conv_insert_participant')
    and not (
      coalesce(p.qual, '') || coalesce(p.with_check, '')
      ~ '(is_conversation_participant|can_join_conversation)'
    );
$$;

grant execute on function public.audit_messaging_policies() to authenticated;

notify pgrst, 'reload schema';
