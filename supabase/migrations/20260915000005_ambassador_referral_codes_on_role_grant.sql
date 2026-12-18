-- ============================================================================
-- BreedHub — granting the Ambassador role mints referral infrastructure
--
-- WHY
--   An Ambassador's shareable links are the entire point of the role, so they
--   must exist the moment the role does. Today they are minted in the
--   application layer only (`ensureReferralCodes()`, called from
--   `claimRoleEnrollment` and from /api/auth/entitlements).
--
--   That is not authoritative. Any account that receives the Ambassador role
--   without passing through those two call sites — seeded by a script, granted
--   administratively, restored from a backup, or provisioned by a future code
--   path — ends up holding the permanent entitlements with NO standard code and
--   NO promotional code. The user-visible result is an Ambassador Center that
--   cannot render a link or generate a QR code, and no error anywhere to explain
--   it. This already happened once in this project: retiring the placeholder
--   Ambassador profile cascaded its `JUVIE` / `JUVIE-FREE1M` codes away because
--   `referral_codes.user_id` references `profiles(id) ON DELETE CASCADE`.
--
-- WHAT THIS DOES
--   Makes the rule structural, the same way
--   `20260915000003_promo_codes_require_privileged_role.sql` made the promo-owner
--   rule structural: a trigger on `user_roles` mints both codes whenever a live
--   `ambassador` role row appears (inserted, or restored from revoked). It is
--   idempotent and additive — it never rewrites or deletes an existing code, so
--   links users have already shared keep working.
--
--   Derivation matches the application exactly, and matches
--   `20260914000007_referral_code_backfill` and
--   `20260915000004_ambassador_referral_code_backfill`: handle uppercased and
--   stripped to alphanumerics, truncated to 20, falling back to the display
--   name, numeric suffix on collision. Promotional code is `<base>-FREE1M`.
--
--   Ordering is safe by construction: this fires on the `user_roles` row, so the
--   live ambassador role already exists when the promotional code is inserted,
--   which is precisely the condition `enforce_promo_code_privilege()` requires.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Reusable, idempotent minting helper
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.ensure_referral_codes(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_handle text;
  v_display text;
  v_base text;
  v_code text;
  v_suffix integer;
begin
  if p_user_id is null then
    return;
  end if;

  select p.handle, p.display_name into v_handle, v_display
  from public.profiles p
  where p.id = p_user_id;

  if not found then
    return;
  end if;

  v_base := upper(regexp_replace(coalesce(nullif(v_handle, ''), v_display, 'user'), '[^a-zA-Z0-9]', '', 'g'));
  v_base := left(coalesce(nullif(v_base, ''), 'USER'), 20);

  -- Standard code: reuse an existing one if present, otherwise derive a unique one.
  if exists (
    select 1 from public.referral_codes rc
    where rc.user_id = p_user_id and rc.kind = 'standard'
  ) then
    select rc.code into v_code from public.referral_codes rc
    where rc.user_id = p_user_id and rc.kind = 'standard'
    limit 1;
  else
    v_code := v_base;
    v_suffix := 0;
    while exists (
      select 1 from public.referral_codes rc
      where rc.code = v_code and rc.user_id <> p_user_id
    ) loop
      v_suffix := v_suffix + 1;
      v_code := v_base || v_suffix::text;
    end loop;

    insert into public.referral_codes (user_id, code, kind)
    values (p_user_id, v_code, 'standard')
    on conflict do nothing;
  end if;

  -- Promotional free-month link. Only reached for privileged accounts (the
  -- caller is the ambassador-role trigger), and the own-owner guard from
  -- migration 00003 still applies on insert.
  if not exists (
    select 1 from public.referral_codes rc
    where rc.user_id = p_user_id and rc.kind = 'promo'
  ) then
    insert into public.referral_codes (user_id, code, kind)
    values (p_user_id, v_code || '-FREE1M', 'promo')
    on conflict do nothing;
  end if;
end $$;

comment on function public.ensure_referral_codes(uuid) is
  'Idempotently mints an account''s standard and promotional referral codes from its handle. Mirrors ensureReferralCodes() in the application layer.';

-- Internal helper only: invoked by triggers, never over the API.
revoke execute on function public.ensure_referral_codes(uuid) from public;
revoke execute on function public.ensure_referral_codes(uuid) from anon;
revoke execute on function public.ensure_referral_codes(uuid) from authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Mint on gaining the Ambassador role
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.trg_ambassador_referral_codes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'ambassador' and new.revoked_at is null then
    perform public.ensure_referral_codes(new.user_id);
  end if;
  return new;
end $$;

comment on function public.trg_ambassador_referral_codes() is
  'Grants an Ambassador their standard and promotional referral codes as part of acquiring the role.';

drop trigger if exists trg_ambassador_referral_codes on public.user_roles;
create trigger trg_ambassador_referral_codes
  after insert or update of role, revoked_at on public.user_roles
  for each row execute function public.trg_ambassador_referral_codes();

revoke execute on function public.trg_ambassador_referral_codes() from public;
revoke execute on function public.trg_ambassador_referral_codes() from anon;
revoke execute on function public.trg_ambassador_referral_codes() from authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Bring every existing Ambassador into line, then verify
-- ────────────────────────────────────────────────────────────────────────────

do $$
declare
  r record;
begin
  for r in
    select distinct ur.user_id
    from public.user_roles ur
    where ur.role = 'ambassador'
      and ur.revoked_at is null
  loop
    perform public.ensure_referral_codes(r.user_id);
  end loop;
end $$;

-- audit_ambassador_records() already reports referral_codes:standard /
-- referral_codes:promo (migration 00004), so the test suite now proves this
-- invariant holds rather than trusting that the trigger ran.
