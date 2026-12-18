-- ============================================================================
-- BreedHub — discovery interests & browsing preferences
--
-- Both onboarding flows asked the user "What breeds interest you?" and "How far
-- should we look?" and then threw the answers away: the answers only existed in
-- React state, so nothing was ever personalized and the questions were
-- effectively decorative. This migration gives those answers a home in the one
-- canonical `profiles` row so every interface (website, Buyer, Breeder,
-- Ambassador, Admin) can read and honour them.
--
-- Scope: two additive, user-writable preference columns plus an index for the
-- "dogs matching my interests" discovery query. No authorization changes — the
-- existing `profiles_update_self` policy still governs the row, and the
-- privilege guard trigger continues to protect `role`, `banned`,
-- `suspended_until`, `verification_state`, and `email`.
--
-- Note: `interests` holds breed NAMES as entered/chosen by the user (including
-- breeds not yet present in `breeds`), so it is intentionally text[] rather than
-- a breed_id FK array — a user's stated interest must not be lost because a
-- breeder wrote the breed slightly differently.
-- ============================================================================

alter table public.profiles
  add column if not exists interests text[] not null default '{}',
  add column if not exists browsing_distance_miles integer not null default 50,
  add column if not exists browsing_preferences jsonb not null default '{}'::jsonb,
  -- Health testing / registry claims a breeder DECLARES about their own
  -- program ("OFA", "Embark DNA", …). These are deliberately separate from
  -- `verification_state`, which only an administrator can set: a declaration is
  -- self-reported and must never be presented as BreedHub verification.
  add column if not exists health_declarations text[] not null default '{}';

-- Guardrails: a distance of 0 or a negative number would silently break every
-- distance-aware query, so keep it in a sane range at the database level.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_browsing_distance_miles_check'
  ) then
    alter table public.profiles
      add constraint profiles_browsing_distance_miles_check
      check (browsing_distance_miles between 1 and 1000);
  end if;
end $$;

-- Normalize interests: trim, drop empties, de-duplicate. Enforced here so the
-- client cannot create "French Bulldog", " french bulldog " and "French
-- Bulldog " as three different interests.
create or replace function public.normalize_profile_interests()
returns trigger
language plpgsql
as $$
begin
  if new.interests is not null then
    select coalesce(array_agg(distinct lower(btrim(i)) order by lower(btrim(i))), '{}')
      into new.interests
      from unnest(new.interests) as i
     where btrim(i) <> '';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_normalize_interests on public.profiles;
create trigger trg_profiles_normalize_interests
  before insert or update of interests on public.profiles
  for each row execute function public.normalize_profile_interests();

-- Declarations get the same normalization (they are rendered as badges and
-- compared for equality, so casing/whitespace drift must not create dupes).
create or replace function public.normalize_profile_declarations()
returns trigger
language plpgsql
as $$
begin
  if new.health_declarations is not null then
    select coalesce(array_agg(distinct btrim(d) order by btrim(d)), '{}')
      into new.health_declarations
      from unnest(new.health_declarations) as d
     where btrim(d) <> '';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_normalize_declarations on public.profiles;
create trigger trg_profiles_normalize_declarations
  before insert or update of health_declarations on public.profiles
  for each row execute function public.normalize_profile_declarations();

create index if not exists profiles_health_declarations_gin_idx
  on public.profiles using gin (health_declarations);

-- Discovery reads `interests` with an array overlap (`&&`) against a breed name
-- or slug; a GIN index keeps that off a sequential scan as the user table grows.
create index if not exists profiles_interests_gin_idx
  on public.profiles using gin (interests);

-- Backfill: Breeders who completed onboarding before this migration described
-- their program in `primary_breeds` but never had an interests column. Seed
-- their interests from it so the feature works for existing accounts too
-- instead of only for accounts created after this migration.
update public.profiles
   set interests = (
         select coalesce(array_agg(distinct lower(btrim(b)) order by lower(btrim(b))), '{}')
           from unnest(primary_breeds) as b
          where btrim(b) <> ''
       )
 where (interests is null or interests = '{}')
   and primary_breeds is not null
   and array_length(primary_breeds, 1) > 0;
