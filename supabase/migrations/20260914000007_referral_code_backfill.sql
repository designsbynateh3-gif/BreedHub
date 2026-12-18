-- ============================================================================
-- Referral code backfill
--
-- New accounts get their standard + promotional codes from
-- `ensureReferralCodes()` at signup (and lazily via /api/referral/program).
-- Accounts created before that path existed — or seeded directly, like the
-- bootstrap admin — had NO codes at all, so their Referral/Ambassador Center
-- rendered an empty state and there was no link to share.
--
-- This backfills every profile that is missing a code, using the same rules the
-- application uses: the code derives from the account handle (uppercased,
-- alphanumeric), falling back to the display name, with a numeric suffix on
-- collision. Promotional code = "<base>-FREE1M".
--
-- Idempotent: only inserts what is missing, and never touches existing codes.
-- ============================================================================

do $$
declare
  p record;
  v_base text;
  v_code text;
  v_suffix integer;
begin
  for p in
    select pr.id, pr.handle, pr.display_name
    from public.profiles pr
    where not exists (
      select 1 from public.referral_codes rc
      where rc.user_id = pr.id and rc.kind = 'standard'
    )
  loop
    v_base := upper(regexp_replace(coalesce(nullif(p.handle, ''), p.display_name, 'user'), '[^a-zA-Z0-9]', '', 'g'));
    v_base := left(coalesce(nullif(v_base, ''), 'USER'), 20);
    v_code := v_base;
    v_suffix := 0;

    while exists (
      select 1 from public.referral_codes rc
      where rc.code = v_code and rc.kind = 'standard'
    ) loop
      v_suffix := v_suffix + 1;
      v_code := v_base || v_suffix::text;
    end loop;

    insert into public.referral_codes (user_id, code, kind)
    values (p.id, v_code, 'standard')
    on conflict do nothing;

    if not exists (
      select 1 from public.referral_codes rc
      where rc.user_id = p.id and rc.kind = 'promo'
    ) then
      insert into public.referral_codes (user_id, code, kind)
      values (p.id, v_code || '-FREE1M', 'promo')
      on conflict do nothing;
    end if;
  end loop;
end $$;
