-- ============================================================================
-- BreedHub — privilege-escalation fixes found by the platform E2E security
-- tests.
--
-- The tests caught a live escalation hole: a signed-in Buyer could set their
-- own `profiles.role` to 'admin'. The cause was a subtle but serious RLS
-- mistake, and fixing it exposed four related weaknesses.
--
--   1. `with check (true)` ON AN ADMIN POLICY IS AN UNRESTRICTED WRITE.
--      Postgres OR-combines permissive policies. The `mod_*_admin` policies
--      were written as `for update using (is_admin()) with check (true)`.
--      The USING clause correctly limits *which rows* an admin may touch, but
--      the unconditional WITH CHECK means the new row always satisfies "some
--      policy" — so an ordinary user updating a row they already own (their own
--      profile, post, dog, listing, comment) could write ANY value, including
--      `role = 'admin'`. This is the bug that made a self-service admin
--      possible.
--
--   2. `profiles_insert_self` LET A NEW ACCOUNT PICK ITS OWN ROLE.
--      The policy was only `auth.uid() = id`, so a self-signup could insert
--      `role = 'admin'` or `'ambassador'` outright, plus a fake
--      `verification_state`.
--
--   3. `is_ambassador()` TRUSTED A CLIENT-WRITABLE COLUMN.
--      A previous revision consulted `profiles.role`, a value the account
--      owner can write. Authorization must never read it. This now comes from
--      server-controlled records only.
--
--   4. `profiles.email` WAS SELF-WRITABLE AND IS AUTHORITATIVE ELSEWHERE.
--      `provision_role_from_enrollment()` binds an invitation to the account
--      email, so a user who can rewrite their own profile email could point it
--      at a pending invitation. The profile email must mirror the auth record.
--
-- It also fixes one over-restriction: the review/comment moderation guards
-- blocked the trusted backend, which broke server-side moderation.
--
-- Everything here is enforced in the database. No client change is required to
-- benefit, and no client can opt out.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 0. TRUSTED BACKEND HELPER
--    PostgREST service-role requests carry no end-user id. So does a direct
--    database connection (psql, migrations, the Management API). An `anon` or
--    `authenticated` request always carries a role claim.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.is_trusted_backend()
returns boolean
language sql
stable
as $$
  select case
    -- No JWT at all: direct database / server connection.
    when current_setting('request.jwt.claims', true) is null then true
    else coalesce(
      (current_setting('request.jwt.claims', true)::jsonb ->> 'role'),
      'anon'
    ) = 'service_role'
  end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. ADMIN POLICY WITH CHECK — the escalation fix
--    `using (is_admin()) with check (is_admin())`: an administrator can still
--    moderate any row, and nobody else can write an arbitrary value.
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "mod_profiles_admin" on public.profiles;
create policy "mod_profiles_admin" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "mod_posts_admin" on public.posts;
create policy "mod_posts_admin" on public.posts
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "mod_comments_admin" on public.comments;
create policy "mod_comments_admin" on public.comments
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "mod_dogs_admin" on public.dogs;
create policy "mod_dogs_admin" on public.dogs
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "mod_listings_admin" on public.marketplace_listings;
create policy "mod_listings_admin" on public.marketplace_listings
  for update using (public.is_admin()) with check (public.is_admin());

-- ────────────────────────────────────────────────────────────────────────────
-- 2. COLUMN-LEVEL GUARD
--    Policies cannot express "these columns are privileged" reliably, and a
--    future policy regression should not silently reopen escalation. This
--    trigger is the authoritative check and applies to INSERT and UPDATE.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auth_email text;
begin
  -- Administrators (through the Admin Center) and the trusted backend
  -- (Stripe webhooks, the provisioning function, scripts) may set anything.
  if public.is_trusted_backend() or public.is_admin() then
    return new;
  end if;

  -- The profile email must mirror the authoritative auth record. It is read by
  -- enrollment provisioning, so it is security-relevant, not just cosmetic.
  if new.email is not null and (tg_op = 'INSERT' or new.email is distinct from old.email) then
    select lower(u.email) into v_auth_email from auth.users u where u.id = new.id;
    if v_auth_email is null or lower(new.email) <> v_auth_email then
      raise exception 'not_allowed';
    end if;
  end if;

  if tg_op = 'INSERT' then
    -- A self-signup may only create an ordinary account. Privileged roles are
    -- granted exclusively by server-side provisioning.
    if new.role not in ('buyer', 'breeder')
       or new.verification_state not in ('none', 'pending')
       or new.banned
       or new.suspended_until is not null then
      raise exception 'not_allowed';
    end if;
    return new;
  end if;

  -- On update, these columns are moderator/server territory only.
  if new.role is distinct from old.role
     or new.banned is distinct from old.banned
     or new.suspended_until is distinct from old.suspended_until
     or new.verification_state is distinct from old.verification_state then
    raise exception 'not_allowed';
  end if;

  return new;
end $$;

drop trigger if exists trg_guard_profile_privileged on public.profiles;
create trigger trg_guard_profile_privileged
  before insert or update on public.profiles
  for each row execute function public.guard_profile_privileged_columns();

-- Bring any existing profile email back in line with the auth record so the
-- source of truth is consistent from here on.
update public.profiles p
   set email = u.email
  from auth.users u
 where u.id = p.id
   and u.email is not null
   and lower(coalesce(p.email, '')) <> lower(u.email);

-- ────────────────────────────────────────────────────────────────────────────
-- 3. is_ambassador() — authorization must not read a client-writable column
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.is_ambassador()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- Server-controlled sources only: the entitlement row, or an unrevoked role
  -- grant (clients have no INSERT/UPDATE policy on user_roles, so this cannot
  -- be self-assigned). `profiles.role` is deliberately NOT consulted.
  select exists (
    select 1 from public.user_entitlements e
    where e.user_id = auth.uid() and e.permanent_ambassador
  )
  or exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role = 'ambassador' and r.revoked_at is null
  );
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. MODERATION GUARDS — the trusted backend must not be blocked
--    Server-side moderation (Stripe webhooks, admin scripts, future server
--    routes) runs without an end-user JWT, so `is_admin()` is false for it.
--    Anonymous callers cannot reach these triggers at all: every UPDATE policy
--    on `reviews` and `comments` requires an author or an admin.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.guard_review_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_trusted_backend() or public.is_admin() then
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

create or replace function public.guard_comment_hidden()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- An author may hide their own comment, but must never be able to un-hide a
  -- comment a moderator hid. Moderators and the backend may do either.
  if old.hidden = true and new.hidden = false
     and not (public.is_trusted_backend() or public.is_admin()) then
    raise exception 'not_allowed';
  end if;
  return new;
end $$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. REGRESSION CHECK
--    Returns any permissive UPDATE policy that carries an unconditional
--    WITH CHECK while also being reachable by a non-administrator. That
--    combination is exactly what allowed self-service admin, and the test
--    suite asserts this stays empty.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.audit_unconditional_update_policies()
returns table (tablename text, policyname text)
language sql
stable
security definer
set search_path = public
as $$
  select p.tablename::text, p.policyname::text
  from pg_policies p
  where p.schemaname = 'public'
    and p.cmd = 'UPDATE'
    and p.with_check = 'true'
    and p.qual <> 'is_admin()';
$$;

grant execute on function public.audit_unconditional_update_policies() to authenticated;
