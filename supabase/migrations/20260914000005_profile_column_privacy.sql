-- ============================================================================
-- BreedHub — profile column privacy (final production pass)
--
-- PROBLEM
--   `public.profiles` was readable with `using (true)`, and it stores `email`,
--   `banned`, and `suspended_until`. Because PostgREST exposes the `public`
--   schema, ANY holder of the anon key could read every member's email address
--   directly — `GET /rest/v1/profiles?select=email` — with no screen involved
--   and no way for the application to prevent it.
--
-- WHY A GRANT FIX AND NOT RLS
--   Row-level security filters ROWS, not columns, and the platform genuinely
--   needs every member's public profile readable: signed-out visitors browse
--   breeder storefronts, and PostgREST FK embeds such as
--   `author:profiles!posts_author_id_fkey(display_name)` require a real table
--   (a view cannot be embedded). The only correct lever is PostgreSQL
--   COLUMN-level privileges: keep row visibility as it is and grant only the
--   columns each role is allowed to see.
--
--   A column REVOKE has no effect while the role still holds table-level
--   SELECT, so the table-level grant is dropped and rebuilt as explicit
--   column grants.
--
-- WHAT STILL WORKS (checked before writing this)
--   * Public column embeds — every app embed already lists explicit columns.
--   * `guard_profile_privileged_columns` and `provision_role_from_enrollment`
--     read `profiles.email`; both are SECURITY DEFINER and unaffected.
--   * Service-role code (web auth context, Stripe webhooks, provisioning, and
--     the Admin routes) keeps its own grants and can read the private columns.
--   * INSERT/UPSERT are untouched — only SELECT is being narrowed.
--
-- MAINTENANCE
--   Any future column added to `public.profiles` must be added to one of the
--   GRANT lists below, otherwise clients cannot select it.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Rebuild SELECT privileges from scratch
-- ────────────────────────────────────────────────────────────────────────────
revoke select on public.profiles from anon, authenticated;

-- Public storefront fields — what a signed-out visitor may see.
grant select (
  id, handle, display_name, avatar_url, cover_url, bio, role, location,
  kennel_name, website, years_breeding, primary_breeds, health_declarations,
  verification_state, onboarded, created_at, updated_at
) on public.profiles to anon;

-- Signed-in members additionally get the preference columns their own Settings
-- and onboarding screens read. These carry no PII; RLS still governs which ROWS
-- are visible.
grant select (
  id, handle, display_name, avatar_url, cover_url, bio, role, location,
  kennel_name, website, years_breeding, primary_breeds, health_declarations,
  verification_state, onboarded, created_at, updated_at,
  interests, browsing_distance_miles, browsing_preferences,
  notification_settings, privacy_settings
) on public.profiles to authenticated;

-- Deliberately NOT granted to anon or authenticated:
--   email            — PII, and security-relevant (role enrollment is bound to
--                      it, so it must stay non-self-writable and non-public)
--   banned           — moderation state
--   suspended_until  — moderation state

-- ────────────────────────────────────────────────────────────────────────────
-- 2. `profiles_update_self` must not reference a now-unreadable column
--    Its WITH CHECK compared `banned` against the stored value via a subquery.
--    With `banned` no longer selectable by `authenticated`, that subquery would
--    fail with "permission denied for column banned" on EVERY profile save.
--    The privileged-column guard trigger already forbids a user from changing
--    role / banned / suspended_until / verification_state / email, so this
--    policy only needs to bind the row to its owner.
-- ────────────────────────────────────────────────────────────────────────────
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Regression check — proves the private columns are no longer granted.
--    Returns a row for each sensitive column still readable by a client role.
--    The security test suite asserts this stays empty.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.audit_profile_column_grants()
returns table (role_name text, column_name text)
language sql
stable
security definer
set search_path = public
as $$
  select grantee::text, column_name::text
  from information_schema.column_privileges
  where table_schema = 'public'
    and table_name = 'profiles'
    and privilege_type = 'SELECT'
    and grantee in ('anon', 'authenticated')
    and column_name in ('email', 'banned', 'suspended_until');
$$;

grant execute on function public.audit_profile_column_grants() to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Ask PostgREST to reload so the narrowed column privileges take effect
--    immediately instead of after the next restart.
-- ────────────────────────────────────────────────────────────────────────────
notify pgrst, 'reload schema';
