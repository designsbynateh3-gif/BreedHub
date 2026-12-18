-- ============================================================================
-- BreedHub — open (email-less) single-use invitations
--
-- WHY
--   Every invitation was BOUND to one email address, which is the right default:
--   an administrator invites a specific person, and only that person's account
--   can redeem it. But the Ambassador app is a dedicated build handed to exactly
--   one person, and Juvie has not chosen her BreedHub email yet. Requiring an
--   administrator to know it in advance, and to reissue the invitation if she
--   picks a different address, is friction with no security benefit: the
--   invitation is already single-use, expiring, and backed by a 256-bit secret.
--
-- WHAT CHANGES
--   1. `role_enrollments.email` becomes nullable. NULL means an OPEN invitation:
--      the first signed-in account to redeem it is provisioned, and the
--      invitation is consumed immediately, so it can never be redeemed twice.
--   2. A partial unique index permits at most ONE pending open invitation per
--      role, so open invitations cannot silently accumulate.
--   3. `provision_role_from_enrollment()` skips the email comparison for an open
--      invitation and records who actually redeemed it.
--
-- WHAT DOES NOT CHANGE
--   The role is still never chosen by the client, never inferred from an email
--   address, and never written by a client. Provisioning still happens only in
--   this SECURITY DEFINER function, called only with the service role, and the
--   invitation token is still stored solely as a SHA-256 hash. An open
--   invitation is a secret bearer token: possession of it is the whole
--   credential, exactly like an invite link.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Allow an unbound invitation
-- ────────────────────────────────────────────────────────────────────────────

alter table public.role_enrollments alter column email drop not null;

-- At most one PENDING open invitation per role. (The existing
-- (lower(email), role) index cannot express this: NULLs are distinct in a
-- unique index, so it would permit unlimited open invitations.)
create unique index if not exists role_enrollments_pending_open_idx
  on public.role_enrollments (role)
  where status = 'pending' and email is null;

comment on column public.role_enrollments.email is
  'Invitation bound to this address. NULL = open single-use invitation, redeemable by the first signed-in account.';

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Provisioning: skip the email guard for open invitations, and record who
--    actually claimed one.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.provision_role_from_enrollment(
  p_user_id uuid,
  p_enrollment_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enr record;
  v_email text;
  v_role text;
  v_target_role text;
begin
  if p_user_id is null or p_enrollment_id is null then
    raise exception 'invalid_arguments';
  end if;

  -- Lock the enrollment so two concurrent claims cannot both succeed. This is
  -- what makes an OPEN invitation safely single-use.
  select * into v_enr
  from public.role_enrollments
  where id = p_enrollment_id
  for update;

  if not found then
    raise exception 'enrollment_not_found';
  end if;
  if v_enr.status = 'claimed' then
    raise exception 'enrollment_already_claimed';
  end if;
  if v_enr.status = 'revoked' then
    raise exception 'enrollment_revoked';
  end if;
  if v_enr.status <> 'pending' then
    raise exception 'enrollment_not_pending';
  end if;
  if v_enr.expires_at <= now() then
    update public.role_enrollments
       set status = 'expired', updated_at = now()
     where id = v_enr.id;
    raise exception 'enrollment_expired';
  end if;

  v_role := v_enr.role;

  -- The identity is read from the SIGNED-IN account's stored profile, never
  -- from a value supplied by the client.
  select email into v_email from public.profiles where id = p_user_id;
  if v_email is null then
    raise exception 'profile_missing';
  end if;

  -- A BOUND invitation must belong to the account making the request. An OPEN
  -- invitation (email is null) may be redeemed by any signed-in account, and is
  -- consumed below so it can only ever be used once.
  --
  -- The `is not null` test is deliberate: `lower(x) <> lower(NULL)` evaluates to
  -- NULL rather than true, so relying on that comparison to fall through would
  -- work by accident and read as if the guard were missing.
  if v_enr.email is not null and lower(v_email) <> lower(v_enr.email) then
    raise exception 'enrollment_email_mismatch';
  end if;

  -- Make sure an entitlement row exists to attach grants to.
  insert into public.user_entitlements (user_id) values (p_user_id)
  on conflict (user_id) do nothing;

  if v_role = 'ambassador' then
    -- Buyer + full Breeder + Ambassador, permanently, with no Breeder
    -- subscription required.
    update public.user_entitlements
       set permanent_ambassador = true,
           permanent_breeder = true,
           updated_at = now()
     where user_id = p_user_id;

    insert into public.user_roles (user_id, role, source, granted_at, revoked_at, meta)
    values (p_user_id, 'ambassador', 'grant', now(), null,
            jsonb_build_object('enrollment_id', v_enr.id, 'provisioned_at', now()))
    on conflict (user_id, role) do update
      set revoked_at = null, granted_at = now(), meta = excluded.meta;

    insert into public.user_roles (user_id, role, source, granted_at, revoked_at, meta)
    values (p_user_id, 'breeder', 'grant', now(), null,
            jsonb_build_object('reason', 'ambassador_complimentary'))
    on conflict (user_id, role) do update
      set revoked_at = null, granted_at = now(), meta = excluded.meta;

    insert into public.ambassador_profiles (user_id, status, onboarded_at, commission_percent)
    values (p_user_id, 'active', now(), 0.6)
    on conflict (user_id) do update
      set status = 'active',
          onboarded_at = coalesce(public.ambassador_profiles.onboarded_at, now());

    v_target_role := 'ambassador';

  elsif v_role = 'admin' then
    update public.user_entitlements
       set permanent_admin = true, permanent_breeder = true, updated_at = now()
     where user_id = p_user_id;

    insert into public.user_roles (user_id, role, source, granted_at, revoked_at, meta)
    values (p_user_id, 'admin', 'grant', now(), null, jsonb_build_object('enrollment_id', v_enr.id))
    on conflict (user_id, role) do update
      set revoked_at = null, granted_at = now(), meta = excluded.meta;

    insert into public.user_roles (user_id, role, source, granted_at, revoked_at, meta)
    values (p_user_id, 'breeder', 'grant', now(), null,
            jsonb_build_object('reason', 'admin_entitlement'))
    on conflict (user_id, role) do update set revoked_at = null;

    v_target_role := 'admin';

  else
    -- 'breeder': comped / verified breeder without a paid subscription. Normal
    -- paid Breeders are upgraded through Stripe, not through an enrollment.
    update public.user_entitlements
       set permanent_breeder = true, updated_at = now()
     where user_id = p_user_id;

    insert into public.user_roles (user_id, role, source, granted_at, revoked_at, meta)
    values (p_user_id, 'breeder', 'grant', now(), null, jsonb_build_object('enrollment_id', v_enr.id))
    on conflict (user_id, role) do update
      set revoked_at = null, granted_at = now(), meta = excluded.meta;

    v_target_role := 'breeder';
  end if;

  -- Never demote an existing admin.
  update public.profiles
     set role = v_target_role, updated_at = now()
   where id = p_user_id
     and role <> 'admin';

  -- Reserve a Stripe Connect record in its initial state so the Ambassador
  -- Center can show accurate payout status from day one. No bank details are
  -- ever collected here — onboarding happens in Stripe's hosted flow.
  if v_role = 'ambassador' then
    insert into public.stripe_connect_accounts (user_id, status)
    values (p_user_id, 'not_started')
    on conflict (user_id) do nothing;
  end if;

  -- Consume the invitation. For an OPEN invitation this write is what makes the
  -- bearer token single-use; recording the redeeming address keeps the claim
  -- auditable.
  update public.role_enrollments
     set status = 'claimed',
         claimed_by = p_user_id,
         claimed_at = now(),
         email = coalesce(email, lower(v_email)),
         meta = coalesce(meta, '{}'::jsonb)
                || jsonb_build_object('claimed_email', lower(v_email)),
         updated_at = now()
   where id = v_enr.id;

  perform public.create_notification(
    p_user_id,
    'account',
    case
      when v_role = 'ambassador' then 'Your BreedHub Ambassador account is ready'
      when v_role = 'admin' then 'Your BreedHub administrator account is ready'
      else 'Your BreedHub Breeder access is active'
    end,
    case
      when v_role = 'ambassador'
        then 'Full Breeder access and your Ambassador Center are enabled. Connect Stripe to receive payouts.'
      when v_role = 'admin'
        then 'Administrative tools are now available to you.'
      else 'Your Breeder tools are now available.'
    end,
    case when v_role = 'ambassador' then '/app/ambassador-center' else '/app/profile?tab=subscription' end,
    null,
    jsonb_build_object('enrollment_id', v_enr.id, 'role', v_role)
  );

  return jsonb_build_object(
    'ok', true,
    'role', v_role,
    'user_id', p_user_id,
    'enrollment_id', v_enr.id
  );
end $$;

-- SECURITY: provisioning mutates entitlements and role grants. It must only be
-- reachable from trusted server code holding the service role.
revoke execute on function public.provision_role_from_enrollment(uuid, uuid) from public;
revoke execute on function public.provision_role_from_enrollment(uuid, uuid) from anon;
revoke execute on function public.provision_role_from_enrollment(uuid, uuid) from authenticated;
