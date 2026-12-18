-- ============================================================================
-- BreedHub — Ambassador record consistency backfill
--
-- PROBLEM
--   `provision_role_from_enrollment()` writes an Ambassador's whole record set
--   atomically: the Ambassador profile, the referral codes, the Stripe Connect
--   record, and BOTH role rows (ambassador, plus breeder for the complimentary
--   Breeder access). Accounts seeded directly by
--   `scripts/seed-prod-identities.mjs` bypassed it, so an account could hold the
--   permanent entitlements while the derived records were missing.
--
--   That is exactly Juvie's live account: `profiles.role` was 'ambassador' and
--   `permanent_ambassador` / `permanent_breeder` were true, but
--   `ambassador_profiles` and `stripe_connect_accounts` did not exist at all and
--   the `breeder` role row was absent. Her Ambassador Center therefore had no
--   ambassador record to read and could not report a payout state.
--
-- WHAT THIS DOES
--   Creates each derived record that should already exist, using the same
--   defaults the provisioning function uses: status `active`, commission 0.6,
--   Connect `not_started`, role rows sourced as `grant`. Purely additive and
--   idempotent — it never resets a real Stripe Connect account or an existing
--   profile, and it never touches an `admin` profile.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Ambassador profile
-- ────────────────────────────────────────────────────────────────────────────

insert into public.ambassador_profiles (user_id, status, commission_percent)
select e.user_id, 'active', 0.6
from public.user_entitlements e
where e.permanent_ambassador = true
  and not exists (
    select 1 from public.ambassador_profiles ap where ap.user_id = e.user_id
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Stripe Connect record — state only.
--    No Connect account is created here and no banking detail is ever stored in
--    BreedHub: `stripe_connect_account_id` is filled only by Stripe's hosted
--    onboarding flow.
-- ────────────────────────────────────────────────────────────────────────────

insert into public.stripe_connect_accounts (user_id, status, onboarding_complete)
select e.user_id, 'not_started', false
from public.user_entitlements e
where e.permanent_ambassador = true
  and not exists (
    select 1 from public.stripe_connect_accounts sc where sc.user_id = e.user_id
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Role rows. `is_ambassador()` and the Admin interfaces read these, and an
--    Ambassador's complimentary Breeder access is represented as a real breeder
--    grant — not inferred from the entitlement alone.
-- ────────────────────────────────────────────────────────────────────────────

insert into public.user_roles (user_id, role, source, granted_at, revoked_at, meta)
select e.user_id, 'ambassador', 'grant', now(), null,
       jsonb_build_object('reason', 'backfill_ambassador_records')
from public.user_entitlements e
where e.permanent_ambassador = true
on conflict (user_id, role) do update set revoked_at = null;

insert into public.user_roles (user_id, role, source, granted_at, revoked_at, meta)
select e.user_id, 'breeder', 'grant', now(), null,
       jsonb_build_object('reason', 'ambassador_complimentary')
from public.user_entitlements e
where e.permanent_ambassador = true
on conflict (user_id, role) do update set revoked_at = null;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Normalise the display role. Only ever promotes a plain `buyer`; an account
--    that has since become an admin must not be demoted by this backfill.
-- ────────────────────────────────────────────────────────────────────────────

update public.profiles p
set role = 'ambassador', updated_at = now()
where p.role = 'buyer'
  and exists (
    select 1 from public.user_entitlements e
    where e.user_id = p.id and e.permanent_ambassador = true
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Regression check — lists any Ambassador-entitled account still missing a
--    derived record. The test suite asserts this stays empty.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.audit_ambassador_records()
returns table (user_id uuid, missing text)
language sql
stable
security definer
set search_path = public
as $$
  select e.user_id, 'ambassador_profiles'
  from public.user_entitlements e
  where e.permanent_ambassador = true
    and not exists (select 1 from public.ambassador_profiles ap where ap.user_id = e.user_id)
  union all
  select e.user_id, 'stripe_connect_accounts'
  from public.user_entitlements e
  where e.permanent_ambassador = true
    and not exists (select 1 from public.stripe_connect_accounts sc where sc.user_id = e.user_id)
  union all
  select e.user_id, 'user_roles:ambassador'
  from public.user_entitlements e
  where e.permanent_ambassador = true
    and not exists (
      select 1 from public.user_roles r
      where r.user_id = e.user_id and r.role = 'ambassador' and r.revoked_at is null
    )
  union all
  select e.user_id, 'user_roles:breeder'
  from public.user_entitlements e
  where e.permanent_ambassador = true
    and not exists (
      select 1 from public.user_roles r
      where r.user_id = e.user_id and r.role = 'breeder' and r.revoked_at is null
    );
$$;

grant execute on function public.audit_ambassador_records() to authenticated;
