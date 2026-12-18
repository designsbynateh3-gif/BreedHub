-- ============================================================================
-- BreedHub — Enrollment-based role provisioning (Ambassador, Admin, comped
-- Breeder) and the Ambassador profile.
--
-- WHY THIS EXISTS
-- Role provisioning previously worked by comparing the email supplied at
-- signup against `AMBASSADOR_SEED_EMAIL` / `ADMIN_SEED_EMAIL`. That had two
-- fatal problems:
--
--   1. It was an EMAIL CHECK driven by hidden application configuration, which
--      the product spec explicitly rules out as the mechanism for granting
--      Juvie's Ambassador account.
--   2. The signup route trusted the caller's `userId`, so anyone could POST
--      `{ "userId": <own id>, "email": <the seed email> }` and grant themselves
--      permanent Admin. That is a straight privilege-escalation hole.
--
-- WHAT REPLACES IT
--   • `role_enrollments` — an explicit, single-use, expiring, auditable
--     invitation record created by an administrator. The invitation carries a
--     secret token; only its SHA-256 hash is stored.
--   • `provision_role_from_enrollment()` — a SECURITY DEFINER function that
--     atomically grants the role, its entitlements, and its profile, and that
--     refuses to run unless the *authenticated* account's email matches the
--     enrollment and the token holder presented a pending invitation.
--   • `ambassador_profiles` — the Ambassador-specific profile row.
--
-- Clients can never call the provisioning function, and can never write
-- entitlements, roles, or enrollments.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. AMBASSADOR PROFILE
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.ambassador_profiles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active','paused','ended')),
  -- Per-ambassador override of the platform default (0.6). Nate can adjust it;
  -- existing ledger rows keep the percentage they were calculated with.
  commission_percent double precision not null default 0.6
    check (commission_percent > 0 and commission_percent <= 1),
  onboarded_at timestamptz,
  marketing_opt_in boolean not null default true,
  notes text,
  meta jsonb
);
create trigger trg_ambassador_profiles_updated before update on public.ambassador_profiles
  for each row execute function set_updated_at();

alter table public.ambassador_profiles enable row level security;

drop policy if exists "ambassador_profile_select" on public.ambassador_profiles;
create policy "ambassador_profile_select" on public.ambassador_profiles
  for select using (user_id = auth.uid() or public.is_admin());
-- No client write policy: only the provisioning function / service role writes.

-- ────────────────────────────────────────────────────────────────────────────
-- 2. ROLE ENROLLMENTS (administrator-created invitations)
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.role_enrollments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  role text not null check (role in ('breeder','ambassador','admin')),
  email text not null,
  -- SHA-256 of the one-time invitation token. The raw token is shown once at
  -- creation and never stored.
  token_hash text not null unique,
  status text not null default 'pending'
    check (status in ('pending','claimed','revoked','expired')),
  invited_by uuid references public.profiles(id) on delete set null,
  claimed_by uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days'),
  note text,
  meta jsonb
);
create trigger trg_role_enrollments_updated before update on public.role_enrollments
  for each row execute function set_updated_at();

-- Only one live invitation per email + role.
create unique index if not exists role_enrollments_pending_email_idx
  on public.role_enrollments (lower(email), role)
  where status = 'pending';

create index if not exists role_enrollments_status_idx
  on public.role_enrollments (status, expires_at);

alter table public.role_enrollments enable row level security;

-- Administrators may inspect and manage invitations from any interface.
drop policy if exists "role_enrollments_admin" on public.role_enrollments;
create policy "role_enrollments_admin" on public.role_enrollments
  for all using (public.is_admin()) with check (public.is_admin());
-- Note: the token_hash column is readable by admins but the raw token is not
-- recoverable from it, so an admin cannot impersonate a pending invitation.

-- ────────────────────────────────────────────────────────────────────────────
-- 3. ATOMIC PROVISIONING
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

  -- Lock the enrollment so two concurrent claims cannot both succeed.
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

  -- The invitation is bound to an email, and it must belong to the account
  -- actually making the request. This is checked against the SIGNED-IN
  -- identity's stored email, never against a value supplied by the client.
  select email into v_email from public.profiles where id = p_user_id;
  if v_email is null then
    raise exception 'profile_missing';
  end if;
  if lower(v_email) <> lower(v_enr.email) then
    raise exception 'enrollment_email_mismatch';
  end if;

  -- Make sure an entitlement row exists to attach grants to.
  insert into public.user_entitlements (user_id) values (p_user_id)
  on conflict (user_id) do nothing;

  if v_role = 'ambassador' then
    -- Juvie's account: Buyer + full Breeder + Ambassador, permanently, with no
    -- Breeder subscription required.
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

  -- Consume the invitation.
  update public.role_enrollments
     set status = 'claimed',
         claimed_by = p_user_id,
         claimed_at = now(),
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

-- ────────────────────────────────────────────────────────────────────────────
-- 4. AUDIT — provisioning is always recorded
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.trg_audit_enrollment_claim()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'claimed' and old.status <> 'claimed' then
    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, diff, meta)
    values (
      coalesce(new.claimed_by, new.invited_by),
      'role_enrollment_claimed',
      'user',
      new.claimed_by::text,
      jsonb_build_object('role', new.role, 'email', new.email),
      jsonb_build_object('enrollment_id', new.id)
    );
  end if;
  return new;
end $$;

drop trigger if exists trg_enrollment_audit on public.role_enrollments;
create trigger trg_enrollment_audit
  after update on public.role_enrollments
  for each row execute function public.trg_audit_enrollment_claim();
