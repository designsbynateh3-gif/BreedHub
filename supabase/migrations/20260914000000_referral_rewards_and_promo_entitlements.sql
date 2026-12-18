-- ============================================================================
-- BreedHub — Breeder referral rewards, promotional entitlements, and the
-- entitlement-correctness fixes they depend on.
--
-- This migration closes three launch-blocking gaps:
--
--   1. PROMOTIONAL FREE MONTHS GRANTED NOTHING.
--      `has_breeder_access()` (the function RLS uses to decide whether a user
--      may create dogs, list puppies, and send breeding inquiries) ignored
--      `user_entitlements.promotional_until`. A user who redeemed a promotional
--      referral saw "Breeder" in the UI but every write was rejected by RLS.
--      The free month is now a real, server-side entitlement.
--
--   2. THE BREEDER REFERRAL PROGRAM DID NOT EXIST.
--      The spec requires every active Breeder to have a tracked referral link,
--      and to earn exactly one free month of Breeder access at 15 qualifying
--      referrals. Referral rows already existed, but nothing ever counted
--      qualifying referrals or granted a reward.
--
--   3. REWARDS COULD BE FARMED OR DOUBLE-GRANTED.
--      Rewards are now awarded by a SECURITY DEFINER trigger that runs only on
--      real subscription activation, is idempotent per threshold via a unique
--      constraint, and blocks self-referral / promotional double-dipping.
--
-- All authorization stays server-side. Clients may READ their own referral
-- state; they can never write rewards, counts, or entitlements.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. ENTITLEMENT CORRECTNESS — promotional free months are real Breeder access
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.has_breeder_access()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- Permanent grants (Breeder, Juvie's Ambassador/Breeder, Nate's Admin).
  select exists (
    select 1 from public.user_entitlements e
    where e.user_id = auth.uid()
      and (e.permanent_breeder or e.permanent_ambassador or e.permanent_admin)
  )
  -- Promotional free months (promo referral signup, or an earned referral reward).
  or exists (
    select 1 from public.user_entitlements e
    where e.user_id = auth.uid()
      and e.promotional_until is not null
      and e.promotional_until > now()
  )
  -- A live paid/trial subscription.
  or exists (
    select 1 from public.subscriptions s
    where s.user_id = auth.uid()
      and s.status in ('active','trialing')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

-- Keep the "am I an ambassador" helper consistent with the role/profiles column
-- as well as the entitlement row, so Juvie's provisioning works even if only
-- one of the two has been written.
create or replace function public.is_ambassador()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_entitlements e
    where e.user_id = auth.uid() and e.permanent_ambassador
  )
  or exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'ambassador'
  );
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. REFERRAL REWARD CONFIGURATION
--    Editable by Nate from the Admin Center; never trusted from a client.
-- ────────────────────────────────────────────────────────────────────────────

insert into public.platform_settings (key, value)
values (
  'referral_reward_config',
  '{"threshold": 15, "reward_days": 30, "reward_months": 1, "standard_only": true}'::jsonb
)
on conflict (key) do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. QUALIFYING REFERRALS
--    A referral only counts toward a Breeder's reward once the referred user
--    actually holds a live subscription. Promotional (free-month) referrals are
--    deliberately excluded — they are tracked separately.
-- ────────────────────────────────────────────────────────────────────────────

alter table public.referrals
  add column if not exists qualifying boolean not null default false;
alter table public.referrals
  add column if not exists qualified_at timestamptz;
alter table public.referrals
  add column if not exists quality_reason text;

-- Fast lookups for the referrer's qualifying count and for dedupe checks.
create index if not exists referrals_ambassador_qualifying_idx
  on public.referrals (ambassador_id, kind, qualifying)
  where qualifying = true;
create index if not exists referrals_referred_user_idx
  on public.referrals (referred_user_id);
create index if not exists referrals_subscription_idx
  on public.referrals (stripe_subscription_id);

-- ────────────────────────────────────────────────────────────────────────────
-- 4. REWARD LEDGER — auditable, exactly-once
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.referral_rewards (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  breeder_id uuid not null references public.profiles(id) on delete cascade,
  reward_type text not null default 'free_month'
    check (reward_type in ('free_month')),
  -- 1 = first award (the 15th qualifying referral), 2 = second (30th), ...
  threshold_index integer not null check (threshold_index > 0),
  qualifying_count integer not null default 0,
  days_granted integer not null default 30 check (days_granted > 0),
  granted_from timestamptz not null default now(),
  granted_until timestamptz not null,
  source text not null default 'referral_threshold'
    check (source in ('referral_threshold','admin_grant')),
  note text,
  -- The unique constraint IS the idempotency guarantee: a breeder can never be
  -- granted the same threshold twice, no matter how often events replay.
  unique (breeder_id, threshold_index)
);

create index if not exists referral_rewards_breeder_idx
  on public.referral_rewards (breeder_id, created_at desc);

alter table public.referral_rewards enable row level security;

drop policy if exists "referral_rewards_select_owner" on public.referral_rewards;
create policy "referral_rewards_select_owner" on public.referral_rewards
  for select using (breeder_id = auth.uid() or public.is_admin());
-- No insert/update/delete policy: only SECURITY DEFINER functions and the
-- service role may write rewards. A client cannot forge a free month.

-- ────────────────────────────────────────────────────────────────────────────
-- 5. REWARD EVALUATION
--    Called by trigger on real subscription activation. Never client-callable.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.evaluate_referral_rewards(p_breeder_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_threshold integer := 15;
  v_days integer := 30;
  v_count integer := 0;
  v_completed integer := 0;
  i integer;
  v_inserted boolean := false;
begin
  if p_breeder_id is null then
    return 0;
  end if;

  select coalesce((value->>'threshold')::int, 15),
         coalesce((value->>'reward_days')::int, 30)
    into v_threshold, v_days
  from public.platform_settings
  where key = 'referral_reward_config';

  if v_threshold is null or v_threshold < 1 then v_threshold := 15; end if;
  if v_days is null or v_days < 1 then v_days := 30; end if;

  select count(*) into v_count
  from public.referrals
  where ambassador_id = p_breeder_id
    and kind = 'standard'
    and qualifying = true
    and self_referral = false;

  v_completed := v_count / v_threshold;

  for i in 1..v_completed loop
    v_inserted := false;

    insert into public.referral_rewards (
      breeder_id, reward_type, threshold_index, qualifying_count,
      days_granted, granted_from, granted_until, source
    )
    values (
      p_breeder_id, 'free_month', i, v_count,
      v_days, now(), now() + make_interval(days => v_days), 'referral_threshold'
    )
    on conflict (breeder_id, threshold_index) do nothing;
    -- FOUND is false when ON CONFLICT DO NOTHING suppressed the row, which is
    -- exactly the "already granted" case we must not re-extend for.
    if found then
      v_inserted := true;
    end if;

    if v_inserted then
      -- Extend (never shorten) the breeder's Breeder access. Stacking a second
      -- earned month extends the existing expiry instead of overwriting it.
      insert into public.user_entitlements (user_id, promotional_until)
      values (p_breeder_id, now() + make_interval(days => v_days))
      on conflict (user_id) do update
        set promotional_until =
              greatest(
                now(),
                coalesce(public.user_entitlements.promotional_until, now())
              ) + make_interval(days => v_days),
            updated_at = now();

      perform public.create_notification(
        p_breeder_id,
        'referral_conversion',
        'You earned a free month of Breeder access',
        v_count || ' qualifying referrals reached — ' || v_days || ' days added to your Breeder access.',
        '/app/profile?tab=subscription',
        null,
        jsonb_build_object(
          'reward_type', 'free_month',
          'threshold_index', i,
          'qualifying_count', v_count,
          'days_granted', v_days
        )
      );
    end if;
  end loop;

  return v_completed;
end $$;

-- SECURITY: this function mutates entitlements and the reward ledger. It must
-- only ever be invoked by internal triggers / the service role, never by a
-- browser or a mobile client.
revoke execute on function public.evaluate_referral_rewards(uuid) from public;
revoke execute on function public.evaluate_referral_rewards(uuid) from anon;
revoke execute on function public.evaluate_referral_rewards(uuid) from authenticated;

-- Mark a referred user's standard referrals as qualifying, then re-evaluate
-- every affected referrer's reward standing. Idempotent.
create or replace function public.qualify_referrals_for_subscriber(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_user_id is null then
    return;
  end if;

  -- Only standard (non-promotional) referrals from a different person count.
  update public.referrals
     set qualifying = true,
         qualified_at = coalesce(qualified_at, now()),
         quality_reason = 'paid_subscription'
   where referred_user_id = p_user_id
     and kind = 'standard'
     and qualifying = false
     and self_referral = false
     and ambassador_id <> p_user_id;  -- belt-and-braces against self-referral

  for r in
    select distinct ambassador_id
    from public.referrals
    where referred_user_id = p_user_id
      and kind = 'standard'
      and qualifying = true
  loop
    perform public.evaluate_referral_rewards(r.ambassador_id);
  end loop;
end $$;

revoke execute on function public.qualify_referrals_for_subscriber(uuid) from public;
revoke execute on function public.qualify_referrals_for_subscriber(uuid) from anon;
revoke execute on function public.qualify_referrals_for_subscriber(uuid) from authenticated;

-- Trigger: run the moment a subscription becomes genuinely live.
create or replace function public.trg_subscription_qualify_referrals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is null then
    return new;
  end if;
  if new.status in ('active', 'trialing')
     and (new.current_period_end is null or new.current_period_end > now()) then
    perform public.qualify_referrals_for_subscriber(new.user_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_subscription_qualify on public.subscriptions;
create trigger trg_subscription_qualify
  after insert or update of status, current_period_end on public.subscriptions
  for each row execute function public.trg_subscription_qualify_referrals();

-- ────────────────────────────────────────────────────────────────────────────
-- 6. READ-ONLY PROGRESS API (safe for any client)
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.referral_program(p_user_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := coalesce(p_user_id, auth.uid());
  v_threshold integer := 15;
  v_days integer := 30;
  v_total integer := 0;
  v_qualifying integer := 0;
  v_converted integer := 0;
  v_earned integer := 0;
  v_next integer := 0;
  v_promo timestamptz;
  v_codes jsonb;
  v_rewards jsonb;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;
  -- A user may always inspect their own program; admins may inspect anyone's.
  if v_user <> auth.uid() and not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select coalesce((value->>'threshold')::int, 15),
         coalesce((value->>'reward_days')::int, 30)
    into v_threshold, v_days
  from public.platform_settings
  where key = 'referral_reward_config';
  if v_threshold is null or v_threshold < 1 then v_threshold := 15; end if;
  if v_days is null or v_days < 1 then v_days := 30; end if;

  select
    count(*),
    count(*) filter (where qualifying),
    count(*) filter (where conversion_state = 'converted')
    into v_total, v_qualifying, v_converted
  from public.referrals
  where ambassador_id = v_user;

  select count(*) into v_earned
  from public.referral_rewards
  where breeder_id = v_user and source = 'referral_threshold';

  v_next := v_qualifying + (v_threshold - (v_qualifying % v_threshold));
  if v_qualifying > 0 and v_qualifying % v_threshold = 0 then
    v_next := v_qualifying + v_threshold;
  end if;

  select promotional_until into v_promo
  from public.user_entitlements where user_id = v_user;

  select coalesce(jsonb_agg(jsonb_build_object(
           'code', code, 'kind', kind
         ) order by kind), '[]'::jsonb)
    into v_codes
  from public.referral_codes
  where user_id = v_user and active = true;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id,
           'threshold_index', threshold_index,
           'qualifying_count', qualifying_count,
           'days_granted', days_granted,
           'granted_from', granted_from,
           'granted_until', granted_until
         ) order by threshold_index desc), '[]'::jsonb)
    into v_rewards
  from public.referral_rewards
  where breeder_id = v_user;

  return jsonb_build_object(
    'user_id', v_user,
    'threshold', v_threshold,
    'reward_days', v_days,
    'total_referrals', v_total,
    'qualifying_referrals', v_qualifying,
    'converted_referrals', v_converted,
    'remaining_to_next_reward', greatest(v_next - v_qualifying, 0),
    'free_months_earned', v_earned,
    'promotional_until', v_promo,
    'codes', v_codes,
    'rewards', v_rewards
  );
end $$;

grant execute on function public.referral_program(uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. REFERRAL CODES
--    Every Breeder (not only Ambassadors) has shareable codes, and users can
--    read their own codes without needing ambassador privileges.
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "refcodes_select_owner" on public.referral_codes;
create policy "refcodes_select_owner" on public.referral_codes
  for select using (
    auth.uid() = user_id or public.is_admin()
  );

drop policy if exists "refcodes_insert_for_ambassador" on public.referral_codes;
create policy "refcodes_insert_for_breeder" on public.referral_codes
  for insert with check (
    auth.uid() = user_id and public.has_breeder_access()
  );

-- Referral rows: the referrer may read their own referrals; admins see all.
drop policy if exists "referrals_select_ambassador" on public.referrals;
create policy "referrals_select_referrer" on public.referrals
  for select using (
    ambassador_id = auth.uid() or public.is_admin()
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 8. BACKFILL — existing subscribers who were referred before this migration
-- ────────────────────────────────────────────────────────────────────────────

update public.referrals r
   set qualifying = true,
       qualified_at = coalesce(r.qualified_at, now()),
       quality_reason = 'backfill_paid_subscription'
  from public.subscriptions s
 where s.user_id = r.referred_user_id
   and s.status in ('active', 'trialing')
   and (s.current_period_end is null or s.current_period_end > now())
   and r.kind = 'standard'
   and r.qualifying = false
   and r.self_referral = false
   and r.ambassador_id <> r.referred_user_id;

-- Re-evaluate rewards for every referrer touched by the backfill.
do $$
declare
  r record;
begin
  for r in
    select distinct ambassador_id
    from public.referrals
    where qualifying = true and kind = 'standard'
  loop
    perform public.evaluate_referral_rewards(r.ambassador_id);
  end loop;
end $$;
