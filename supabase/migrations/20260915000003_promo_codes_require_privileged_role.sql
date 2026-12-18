-- ============================================================================
-- BreedHub — promotional referral codes require a privileged owner
--
-- WHY
--   Every account was being minted BOTH a standard code and a promotional
--   `<handle>-FREE1M` code. Redeeming a promo code writes a real
--   `user_entitlements.promotional_until`, i.e. it hands the referred person a
--   free month of Breeder access.
--
--   The consequence was that any ordinary Buyer or Breeder could read their own
--   code out of the Referral card and publish `?ref=<handle>-FREE1M`, granting
--   unlimited paid entitlements. The launch spec forbids exactly that ("do not
--   allow users to create free months or commissions by manipulating frontend
--   state or URL parameters") and scopes the promotional link to the Ambassador:
--   "Give Juvie both a standard Ambassador referral link and a promotional
--   referral link."
--
-- WHAT CHANGES
--   1. Promo codes already held by an unprivileged account are deactivated, so
--      those links stop resolving and stop attributing.
--   2. A trigger makes the rule structural: a `kind = 'promo'` row may only be
--      inserted/updated for a user holding a live Ambassador or Admin role.
--      `ensureReferralCodes()` applies the same check in application code; the
--      trigger means no future code path (or hand-written insert) can bypass it.
--
-- WHAT DOES NOT CHANGE
--   Standard referral codes stay available to every account. Breeders still earn
--   their free month the sanctioned way — the 15-qualifying-referral reward
--   ledger (`referral_rewards`) — which is untouched by this migration.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Retire promo codes that belong to an unprivileged account
-- ────────────────────────────────────────────────────────────────────────────

update public.referral_codes rc
   set active = false
 where rc.kind = 'promo'
   and rc.active
   and not exists (
     select 1
       from public.user_roles ur
      where ur.user_id = rc.user_id
        and ur.role in ('ambassador', 'admin')
        and ur.revoked_at is null
   );

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Make the rule structural
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.enforce_promo_code_privilege()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only promo (free-month) codes are restricted. Standard codes are part of the
  -- ordinary Breeder referral program and remain open to every account.
  if new.kind = 'promo' then
    if not exists (
      select 1
        from public.user_roles ur
       where ur.user_id = new.user_id
         and ur.role in ('ambassador', 'admin')
         and ur.revoked_at is null
    ) then
      raise exception 'promo_code_requires_privileged_role'
        using hint = 'Promotional free-month codes may only belong to an Ambassador or administrator.';
    end if;
  end if;
  return new;
end $$;

comment on function public.enforce_promo_code_privilege() is
  'Guards referral_codes: a promotional (-FREE1M) code may only be created for an account holding a live ambassador or admin role.';

drop trigger if exists referral_codes_promo_privilege on public.referral_codes;
create trigger referral_codes_promo_privilege
  before insert or update of kind, user_id on public.referral_codes
  for each row execute function public.enforce_promo_code_privilege();

-- Trigger functions are invoked by the executor, never over the API; remove the
-- default PUBLIC execute grant so it is not exposed as a callable function.
revoke execute on function public.enforce_promo_code_privilege() from public;
revoke execute on function public.enforce_promo_code_privilege() from anon;
revoke execute on function public.enforce_promo_code_privilege() from authenticated;
