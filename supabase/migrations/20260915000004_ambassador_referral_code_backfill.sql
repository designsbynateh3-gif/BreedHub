-- ============================================================================
-- BreedHub — Ambassador referral-code backfill + audit
--
-- PROBLEM
--   `20260915000001_ambassador_consistency_backfill.sql` states that an
--   Ambassador's record set is "the Ambassador profile, the referral codes, the
--   Stripe Connect record, and BOTH role rows" — but it never actually backfilled
--   referral codes, and `audit_ambassador_records()` never checked them.
--
--   So an Ambassador entitled account could pass the completeness audit while
--   having NO shareable link at all. That is exactly what happened to Juvie: her
--   seeded account held the permanent entitlements, yet retiring the placeholder
--   profile cascaded her `JUVIE` / `JUVIE-FREE1M` codes away, and her Ambassador
--   Center had nothing to render, no QR code to generate and no link to share.
--
--   Referral codes are normally minted in the application layer by
--   `ensureReferralCodes()` (at signup, from /api/auth/entitlements, and from
--   `claimRoleEnrollment` during Ambassador onboarding). That covers ordinary
--   traffic, but it is not authoritative: any account provisioned outside those
--   paths — seeded, migrated, or administratively granted — silently ends up
--   with no codes and no error.
--
-- WHAT THIS DOES
--   1. Backfills the standard + promotional code for every Ambassador-entitled
--      account missing one, using the SAME derivation rule as the application
--      (`ensureReferralCodes`) and as `20260914000007_referral_code_backfill`:
--      the handle uppercased and stripped to alphanumerics, truncated to 20,
--      falling back to the display name, with a numeric suffix on collision.
--      Promotional code is `<base>-FREE1M`.
--   2. Extends `audit_ambassador_records()` to report missing referral codes, so
--      the regression is caught by the test suite instead of by a user staring at
--      an empty Ambassador Center.
--
-- Purely additive and idempotent: it only inserts what is missing and never
-- modifies or deletes an existing code, so already-shared links stay valid.
-- Promo codes are inserted here only for Ambassador-entitled accounts, which are
-- privileged — the guard installed by
-- `20260915000003_promo_codes_require_privileged_role.sql` permits exactly that
-- and continues to block every other account.
-- ============================================================================

do $$
declare
  a record;
  v_base text;
  v_code text;
  v_suffix integer;
begin
  for a in
    select pr.id, pr.handle, pr.display_name
    from public.user_entitlements e
    join public.profiles pr on pr.id = e.user_id
    where e.permanent_ambassador = true
      and (
        not exists (
          select 1 from public.referral_codes rc
          where rc.user_id = e.user_id and rc.kind = 'standard'
        )
        or not exists (
          select 1 from public.referral_codes rc
          where rc.user_id = e.user_id and rc.kind = 'promo'
        )
      )
  loop
    v_base := upper(regexp_replace(coalesce(nullif(a.handle, ''), a.display_name, 'user'), '[^a-zA-Z0-9]', '', 'g'));
    v_base := left(coalesce(nullif(v_base, ''), 'USER'), 20);
    v_code := v_base;
    v_suffix := 0;

    while exists (
      select 1 from public.referral_codes rc
      where rc.code = v_code and rc.user_id <> a.id
    ) loop
      v_suffix := v_suffix + 1;
      v_code := v_base || v_suffix::text;
    end loop;

    -- The suffixed code is what the standard link uses; the promo link is built
    -- from it so both are guaranteed unique together.
    if not exists (
      select 1 from public.referral_codes rc
      where rc.user_id = a.id and rc.kind = 'standard'
    ) then
      insert into public.referral_codes (user_id, code, kind)
      values (a.id, v_code, 'standard')
      on conflict do nothing;
    else
      select rc.code into v_code
      from public.referral_codes rc
      where rc.user_id = a.id and rc.kind = 'standard';
    end if;

    if not exists (
      select 1 from public.referral_codes rc
      where rc.user_id = a.id and rc.kind = 'promo'
    ) then
      insert into public.referral_codes (user_id, code, kind)
      values (a.id, v_code || '-FREE1M', 'promo')
      on conflict do nothing;
    end if;
  end loop;
end $$;

-- ────────────────────────────────────────────────────────────────────────────
-- Extend the completeness audit to cover referral codes. `create or replace` on
-- the existing signature, so the function the test suite calls keeps working and
-- simply reports more.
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
    )
  union all
  -- An Ambassador with no shareable link is broken in a way the user sees
  -- immediately: an empty Ambassador Center with no QR code to produce.
  select e.user_id, 'referral_codes:standard'
  from public.user_entitlements e
  where e.permanent_ambassador = true
    and not exists (
      select 1 from public.referral_codes rc
      where rc.user_id = e.user_id and rc.kind = 'standard'
    )
  union all
  select e.user_id, 'referral_codes:promo'
  from public.user_entitlements e
  where e.permanent_ambassador = true
    and not exists (
      select 1 from public.referral_codes rc
      where rc.user_id = e.user_id and rc.kind = 'promo'
    );
$$;

grant execute on function public.audit_ambassador_records() to authenticated;
