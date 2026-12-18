-- ============================================================================
-- BreedHub complete schema
-- Mirrors packages/shared/src/types.ts 1:1 (names, types, nullability).
-- RLS: users may read most public profiles/dogs/listings, but write own data.
-- Privileged ops (roles, subscriptions, commissions, moderation) are
-- server-only via the service role account, or via explicit policies below.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ── updated_at trigger helper ───────────────────────────────────────────────
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ============================================================================
-- BREEDS
-- ============================================================================
create table if not exists public.breeds (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  "group" text,
  description text,
  image_url text,
  size text,
  temperament text[],
  average_lifespan text,
  energy_level text,
  coat text,
  recognized_by text[],
  is_active boolean not null default true
);

-- ============================================================================
-- PROFILES
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email text not null,
  display_name text not null,
  handle text unique not null,
  avatar_url text,
  cover_url text,
  bio text,
  location text,
  role text not null default 'buyer' check (role in ('buyer','breeder','ambassador','admin')),
  onboarded boolean not null default false,
  kennel_name text,
  website text,
  years_breeding integer,
  primary_breeds text[],
  verification_state text not null default 'none' check (verification_state in ('none','pending','verified','expired')),
  notification_settings jsonb not null default '{}'::jsonb,
  privacy_settings jsonb not null default '{}'::jsonb,
  banned boolean not null default false,
  suspended_until timestamptz
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function set_updated_at();

-- ============================================================================
-- ENTITLEMENTS & ROLES
-- Server-managed: no direct RLS write for normal users.
-- ============================================================================
create table if not exists public.user_entitlements (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  permanent_breeder boolean not null default false,
  permanent_ambassador boolean not null default false,
  permanent_admin boolean not null default false,
  promotional_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_ue_updated before update on public.user_entitlements
  for each row execute function set_updated_at();

create table if not exists public.user_roles (
  user_id uuid references public.profiles(id) on delete cascade,
  role text not null check (role in ('buyer','breeder','ambassador','admin')),
  source text not null check (source in ('subscription','grant','promotion','system')),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  meta jsonb,
  primary key (user_id, role)
);

-- ============================================================================
-- SUBSCRIPTIONS & STRIPE
-- ============================================================================
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan text not null default 'monthly' check (plan in ('monthly','annual')),
  status text not null default 'incomplete' check (status in
    ('trialing','active','past_due','canceled','unpaid','incomplete','incomplete_expired','paused')),
  price_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_end timestamptz,
  canceled_at timestamptz,
  cancel_at_period_end boolean not null default false,
  referral_id uuid, -- FK added after referrals table exists (see ALTER below)
  qualifies_ambassador boolean not null default false
);
create trigger trg_subs_updated before update on public.subscriptions
  for each row execute function set_updated_at();

-- referrals must exist before subscriptions FK: create table first, then add FK.
-- (We create referrals below and add the FK afterward.)

create table if not exists public.subscription_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  stripe_event_id text unique not null,
  payload jsonb
);

create table if not exists public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  code text not null,
  kind text not null default 'standard' check (kind in ('standard','promo')),
  active boolean not null default true,
  total_clicks integer not null default 0,
  unique (code, kind)
);

create table if not exists public.referral_clicks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  referral_code_id uuid not null references public.referral_codes(id) on delete cascade,
  ip_hash text,
  referrer text,
  utm_source text,
  converted boolean not null default false
);

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ambassador_id uuid not null references public.profiles(id) on delete cascade,
  referral_code_id uuid references public.referral_codes(id) on delete set null,
  code text not null,
  kind text not null default 'standard' check (kind in ('standard','promo')),
  referred_user_id uuid not null references public.profiles(id) on delete cascade,
  registered_at timestamptz not null default now(),
  subscription_activated_at timestamptz,
  promo_free_month_started timestamptz,
  promo_free_month_expires timestamptz,
  stripe_subscription_id text,
  conversion_state text not null default 'registered' check (conversion_state in ('registered','trial','converted','churned')),
  self_referral boolean not null default false
);

alter table public.subscriptions
  drop constraint if exists subscriptions_referral_id_fkey;
alter table public.subscriptions
  add constraint subscriptions_referral_id_fkey foreign key (referral_id)
  references public.referrals(id) on delete set null;

create table if not exists public.ambassador_payouts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ambassador_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending',
  amount_cents integer not null default 0,
  currency text not null default 'USD',
  payout_date timestamptz,
  stripe_payout_id text,
  period_start timestamptz not null default now(),
  period_end timestamptz not null default now()
);

create table if not exists public.ambassador_commissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ambassador_id uuid not null references public.profiles(id) on delete cascade,
  referral_id uuid not null references public.referrals(id) on delete cascade,
  subscription_id text not null,
  customer_id text,
  gross_amount_cents integer not null default 0,
  qualifying_amount_cents integer not null default 0,
  deductions_cents integer not null default 0,
  commission_percent double precision not null default 0.6,
  commission_amount_cents integer not null default 0,
  currency text not null default 'USD',
  accounting_period text not null,
  status text not null default 'pending' check (status in ('pending','paid','voided')),
  paid_at timestamptz,
  payout_id uuid references public.ambassador_payouts(id) on delete set null
);

create table if not exists public.stripe_connect_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  stripe_connect_account_id text unique,
  status text not null default 'not_started' check (status in ('not_started','onboarding','connected','restricted','needs_attention')),
  onboarding_complete boolean not null default false,
  details jsonb
);
create trigger trg_connect_updated before update on public.stripe_connect_accounts
  for each row execute function set_updated_at();

-- ============================================================================
-- DOGS
-- ============================================================================
create table if not exists public.dogs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  breed_id uuid references public.breeds(id) on delete set null,
  breed_text text,
  sex text not null check (sex in ('male','female')),
  birth_date date,
  age_text text,
  description text,
  temperament text[],
  size text,
  coat text,
  color text,
  registration_number text,
  breeding_status text not null default 'not_available' check (breeding_status in
    ('not_available','available_stud','available_female','planned','inquiry_only')),
  breeding_fee_cents integer,
  is_stud boolean not null default false,
  is_breeding_female boolean not null default false,
  health_verified boolean not null default false,
  microchipped boolean not null default false,
  availability text,
  facebook text,
  instagram text,
  website text,
  public boolean not null default true,
  deleted_at timestamptz
);
create trigger trg_dogs_updated before update on public.dogs
  for each row execute function set_updated_at();

create table if not exists public.dog_media (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs(id) on delete cascade,
  kind text not null check (kind in ('photo','video','3d')),
  url text not null,
  thumb_url text,
  sort_order integer not null default 0,
  uploader_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  meta jsonb
);

create table if not exists public.dog_health_records (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs(id) on delete cascade,
  record_type text not null,
  provider text,
  result text,
  status text not null default 'breeder_provided' check (status in
    ('breeder_provided','pending_verification','verified','expired','not_provided')),
  verified_at timestamptz,
  document_url text,
  date_done date,
  created_at timestamptz not null default now()
);

create table if not exists public.dog_testing_records (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs(id) on delete cascade,
  test_name text not null,
  result text,
  status text not null default 'breeder_provided' check (status in
    ('breeder_provided','pending_verification','verified','expired','not_provided')),
  certificate_url text,
  date_done date,
  created_at timestamptz not null default now()
);

create table if not exists public.dog_pedigree_records (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs(id) on delete cascade,
  ancestor_name text not null,
  role text not null default 'other' check (role in ('sire','dam','grandsire','granddam','other')),
  registration_number text,
  created_at timestamptz not null default now()
);

create table if not exists public.dog_parent_relationships (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs(id) on delete cascade,
  parent_dog_id uuid not null references public.dogs(id) on delete cascade,
  role text not null check (role in ('sire','dam')),
  created_at timestamptz not null default now(),
  unique (dog_id, parent_dog_id)
);

-- ============================================================================
-- LITTERS
-- ============================================================================
create table if not exists public.litters (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  breeder_id uuid not null references public.profiles(id) on delete cascade,
  breed_id uuid references public.breeds(id) on delete set null,
  breed_text text,
  sire_id uuid references public.dogs(id) on delete set null,
  dam_id uuid references public.dogs(id) on delete set null,
  expected_birth_date date,
  actual_birth_date date,
  num_puppies integer,
  available_puppies integer,
  reserved_puppies integer,
  sold_puppies integer,
  description text,
  photo_url text,
  breeder_notes text,
  base_price_cents integer,
  status text not null default 'planned' check (status in ('planned','expected','born','weaning','available','reserved','sold','archived'))
);
create trigger trg_litters_updated before update on public.litters
  for each row execute function set_updated_at();

create table if not exists public.litter_puppies (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  litter_id uuid not null references public.litters(id) on delete cascade,
  dog_id uuid references public.dogs(id) on delete set null,
  name text,
  sex text check (sex in ('male','female')),
  color text,
  status text not null default 'available' check (status in ('available','reserved','sold')),
  price_cents integer
);

-- ============================================================================
-- MARKETPLACE
-- ============================================================================
create table if not exists public.marketplace_listings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  breeder_id uuid not null references public.profiles(id) on delete cascade,
  dog_id uuid references public.dogs(id) on delete set null,
  title text not null,
  breed_id uuid references public.breeds(id) on delete set null,
  breed_text text,
  sex text check (sex in ('male','female')),
  age_text text,
  price_cents integer not null default 0,
  currency text not null default 'USD',
  availability text,
  status text not null default 'draft' check (status in
    ('draft','pending_review','published','reserved','sold','unavailable','expired','removed')),
  description text,
  location text,
  deposit_required_cents integer,
  has_3d boolean not null default false,
  published_at timestamptz,
  expires_at timestamptz,
  removed_at timestamptz,
  removed_by uuid references public.profiles(id) on delete set null,
  views integer not null default 0,
  saved_count integer not null default 0,
  health_summary jsonb,
  policies jsonb
);
create trigger trg_listings_updated before update on public.marketplace_listings
  for each row execute function set_updated_at();

create table if not exists public.listing_media (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
  kind text not null check (kind in ('photo','video','3d')),
  url text not null,
  thumb_url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- SOCIAL
-- ============================================================================
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  text text,
  kind text not null default 'text' check (kind in ('photo','video','text','litter','breeding')),
  dog_id uuid references public.dogs(id) on delete set null,
  litter_id uuid references public.litters(id) on delete set null,
  like_count integer not null default 0,
  comment_count integer not null default 0,
  share_count integer not null default 0,
  save_count integer not null default 0,
  hidden boolean not null default false
);
create trigger trg_posts_updated before update on public.posts
  for each row execute function set_updated_at();

create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  kind text not null default 'photo' check (kind in ('photo','video')),
  url text not null,
  thumb_url text,
  width integer,
  height integer,
  created_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  text text not null,
  hidden boolean not null default false
);

create table if not exists public.likes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post','dog','listing','comment')),
  target_id uuid not null,
  unique (user_id, target_type, target_id)
);

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  is_preset boolean not null default false,
  icon text
);

create table if not exists public.saved_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in
    ('dog','listing','breeder','post','breed','breeding_candidate')),
  target_id uuid not null,
  collection_id uuid references public.collections(id) on delete set null,
  unique (user_id, target_type, target_id)
);

create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_type text not null check (following_type in ('user','breed')),
  following_id uuid not null,
  unique (follower_id, following_type, following_id)
);

-- ============================================================================
-- BREEDMATCH
-- ============================================================================
create table if not exists public.breeding_profiles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  dog_id uuid not null unique references public.dogs(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  breed_id uuid references public.breeds(id) on delete set null,
  sex text not null check (sex in ('male','female')),
  age_text text,
  location text,
  preferred_distance_miles integer,
  pedigree jsonb,
  health_testing jsonb,
  temperament text[],
  size text,
  coat text,
  color text,
  breeding_history jsonb,
  offspring_info jsonb,
  breeding_fee_cents integer,
  availability text not null default 'inquiry_only' check (availability in
    ('available','planned','unavailable','inquiry_only')),
  is_stud boolean not null default false,
  is_female_available boolean not null default false,
  active boolean not null default true
);
create trigger trg_bp_updated before update on public.breeding_profiles
  for each row execute function set_updated_at();

create table if not exists public.breeding_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  requesting_breeder_id uuid not null references public.profiles(id) on delete cascade,
  requesting_dog_id uuid references public.dogs(id) on delete set null,
  receiving_breeder_id uuid not null references public.profiles(id) on delete cascade,
  proposed_dog_id uuid references public.dogs(id) on delete set null,
  message text,
  location text,
  availability text,
  proposed_fee_cents integer,
  testing_information jsonb,
  status text not null default 'pending' check (status in
    ('pending','accepted','declined','requested_info','conversation','completed','withdrawn')),
  responded_at timestamptz
);
create trigger trg_inq_updated before update on public.breeding_inquiries
  for each row execute function set_updated_at();

-- ============================================================================
-- MESSAGING
-- ============================================================================
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  context_type text check (context_type in ('listing','dog','breeding_inquiry','general')),
  context_id uuid,
  last_message_at timestamptz
);
create trigger trg_conv_updated before update on public.conversations
  for each row execute function set_updated_at();

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  muted boolean not null default false,
  blocked boolean not null default false,
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  text text,
  attachment_url text,
  attachment_kind text,
  status text not null default 'sent' check (status in ('sent','delivered','read')),
  reported boolean not null default false,
  hidden boolean not null default false
);

-- ============================================================================
-- NOTIFICATIONS / REVIEWS / MODERATION
-- ============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in
    ('like','comment','follow','message','marketplace','saved_listing','breeding_inquiry',
     'inquiry_response','subscription','referral_conversion','ambassador','account',
     'review','report','admin_alert')),
  actor_id uuid references public.profiles(id) on delete set null,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  data jsonb
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  subject_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid references public.marketplace_listings(id) on delete set null,
  rating integer not null check (rating between 1 and 5),
  text text not null,
  verified_interaction boolean not null default false,
  status text not null default 'pending' check (status in ('pending','visible','hidden','removed'))
);
create trigger trg_reviews_updated before update on public.reviews
  for each row execute function set_updated_at();

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in
    ('user','dog','listing','post','comment','review','message','breeder','breed')),
  target_id text not null,
  category text not null check (category in
    ('scam','fraud','misrepresentation','animal_welfare','harassment','spam',
     'illegal_activity','copyright','inappropriate','other')),
  description text,
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz
);

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in
    ('dismissed','warning','content_hidden','content_restored','content_removed',
     'account_suspended','account_banned')),
  target_type text not null,
  target_id text,
  report_id uuid references public.reports(id) on delete set null,
  note text,
  meta jsonb
);

create table if not exists public.verification_records (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  document_url text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  target_type text,
  target_id text,
  diff jsonb,
  meta jsonb
);

create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 3D SCANNING
-- ============================================================================
create table if not exists public.scan_jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  dog_id uuid references public.dogs(id) on delete set null,
  listing_id uuid references public.marketplace_listings(id) on delete set null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'capturing' check (status in
    ('capturing','uploaded','queued','processing','succeeded','failed','approved','rejected')),
  frame_count integer not null default 0,
  provider text,
  provider_job_id text,
  input_bucket text not null default 'scan-input',
  output_url text,
  thumb_url text,
  error text,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz
);
create trigger trg_scan_updated before update on public.scan_jobs
  for each row execute function set_updated_at();

-- ============================================================================
-- ANALYTICS / FINANCE
-- ============================================================================
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  event text not null,
  user_id uuid references public.profiles(id) on delete set null,
  session_id text,
  meta jsonb
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  listing_id uuid references public.marketplace_listings(id) on delete set null,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents integer not null default 0,
  currency text not null default 'USD',
  type text not null check (type in ('inquiry','reservation','deposit','purchase','refund','cancel')),
  status text not null default 'pending',
  stripe_payment_intent_id text,
  confirmed boolean not null default false
);

create index if not exists idx_dogs_owner on public.dogs(owner_id, deleted_at);
create index if not exists idx_dogs_breed on public.dogs(breed_id);
create index if not exists idx_listings_status on public.marketplace_listings(status, published_at desc);
create index if not exists idx_listings_breeder on public.marketplace_listings(breeder_id);
create index if not exists idx_posts_author on public.posts(author_id, created_at desc);
create index if not exists idx_posts_liter on public.posts(litter_id);
create index if not exists idx_notifications_user on public.notifications(user_id, read, created_at desc);
create index if not exists idx_messages_conv on public.messages(conversation_id, created_at asc);
create index if not exists idx_referrals_referred on public.referrals(referred_user_id);
create index if not exists idx_referrals_ambassador on public.referrals(ambassador_id, created_at desc);

-- ============================================================================
-- STORAGE BUCKETS
-- ============================================================================
insert into storage.buckets (id, name, public) values
  ('avatars','avatars',true),
  ('dog-media','dog-media',false),
  ('listing-media','listing-media',false),
  ('posts','posts',false),
  ('scan-input','scan-input',false),
  ('scan-assets','scan-assets',false),
  ('verification-docs','verification-docs',false)
on conflict (id) do nothing;

create policy "public read avatars" on storage.objects for select
  using (bucket_id = 'avatars');
create policy "anyone upload avatar" on storage.objects for insert
  with check (bucket_id = 'avatars');
create policy "owner update object" on storage.objects for update
  using (auth.uid()::text = (storage.foldername(name))[1]);
create policy "owner delete object" on storage.objects for delete
  using (auth.uid()::text = (storage.foldername(name))[1]);
-- app-owned buckets (dog-media, listing-media, posts, scan-input, scan-assets,
-- verification-docs) are written via signed upload policies; read enforced by
-- app checks. Allow authenticated insert under user-prefixed folders:
create policy "authed upload app buckets" on storage.objects for insert
  with check (
    bucket_id in ('dog-media','listing-media','posts','scan-input','scan-assets','verification-docs')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "authed read own app bucket" on storage.objects for select
  using (
    bucket_id in ('dog-media','listing-media','posts','scan-input','scan-assets','verification-docs')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.user_entitlements enable row level security;
alter table public.user_roles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_events enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referral_clicks enable row level security;
alter table public.referrals enable row level security;
alter table public.ambassador_commissions enable row level security;
alter table public.ambassador_payouts enable row level security;
alter table public.stripe_connect_accounts enable row level security;
alter table public.breeds enable row level security;
alter table public.dogs enable row level security;
alter table public.dog_media enable row level security;
alter table public.dog_health_records enable row level security;
alter table public.dog_testing_records enable row level security;
alter table public.dog_pedigree_records enable row level security;
alter table public.dog_parent_relationships enable row level security;
alter table public.litters enable row level security;
alter table public.litter_puppies enable row level security;
alter table public.marketplace_listings enable row level security;
alter table public.listing_media enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.comments enable row level security;
alter table public.likes enable row level security;
alter table public.saved_items enable row level security;
alter table public.collections enable row level security;
alter table public.follows enable row level security;
alter table public.breeding_profiles enable row level security;
alter table public.breeding_inquiries enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.reviews enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.verification_records enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.platform_settings enable row level security;
alter table public.scan_jobs enable row level security;
alter table public.analytics_events enable row level security;
alter table public.transactions enable row level security;

-- ── auxiliary helper functions used in policies ────────────────────────────
create or replace function public.is_admin()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.user_entitlements e
    where e.user_id = auth.uid() and e.permanent_admin
  );
$$;

create or replace function public.is_ambassador()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.user_entitlements e
    where e.user_id = auth.uid() and e.permanent_ambassador
  );
$$;

create or replace function public.has_breeder_access()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.user_entitlements e
    where e.user_id = auth.uid()
      and (e.permanent_breeder or e.permanent_ambassador or e.permanent_admin)
  )
  or exists (
    select 1 from public.subscriptions s
    where s.user_id = auth.uid()
      and s.status in ('active','trialing')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

-- ── PROFILES ────────────────────────────────────────────────────────────────
create policy "profiles_select" on public.profiles for select using (true);
create policy "profiles_insert_self" on public.profiles for insert with check (auth.uid() = id);
create policy "profiles_update_self" on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id and role = 'buyer' or auth.uid() = id and (public.is_admin() or public.is_ambassador()));

-- ── BREEDS (public read) ────────────────────────────────────────────────────
create policy "breeds_select" on public.breeds for select using (true);

-- ── DOGS ────────────────────────────────────────────────────────────────────
create policy "dogs_select_public" on public.dogs for select
  using (public = true and deleted_at is null or owner_id = auth.uid());
create policy "dogs_insert_owner" on public.dogs for insert with check (owner_id = auth.uid());
create policy "dogs_update_owner" on public.dogs for update using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "dog_media_select" on public.dog_media for select using (true);
create policy "dog_media_insert_owner" on public.dog_media for insert with check (auth.uid() = uploader_id);
create policy "dog_media_update_owner" on public.dog_media for update using (auth.uid() = uploader_id);
create policy "dog_media_delete_owner" on public.dog_media for delete using (auth.uid() = uploader_id);

create policy "health_record_select" on public.dog_health_records for select using (
  exists (select 1 from public.dogs d where d.id = dog_id and (d.owner_id = auth.uid() or d.public = true))
);
create policy "health_record_write" on public.dog_health_records for insert with check (
  exists (select 1 from public.dogs d where d.id = dog_id and d.owner_id = auth.uid())
);

create policy "testing_record_select" on public.dog_testing_records for select using (
  exists (select 1 from public.dogs d where d.id = dog_id and (d.owner_id = auth.uid() or d.public = true))
);
create policy "testing_record_write" on public.dog_testing_records for insert with check (
  exists (select 1 from public.dogs d where d.id = dog_id and d.owner_id = auth.uid())
);

create policy "pedigree_select" on public.dog_pedigree_records for select using (true);
create policy "pedigree_write" on public.dog_pedigree_records for insert with check (
  exists (select 1 from public.dogs d where d.id = dog_id and d.owner_id = auth.uid())
);

create policy "parent_rel_select" on public.dog_parent_relationships for select using (true);
create policy "parent_rel_write" on public.dog_parent_relationships for insert with check (
  exists (select 1 from public.dogs d where d.id = dog_id and d.owner_id = auth.uid())
);

-- ── LITTERS ─────────────────────────────────────────────────────────────────
create policy "litters_select" on public.litters for select using (true);
create policy "litters_insert_owner" on public.litters for insert with check (auth.uid() = breeder_id);
create policy "litters_update_owner" on public.litters for update using (auth.uid() = breeder_id)
  with check (auth.uid() = breeder_id);

create policy "puppies_select" on public.litter_puppies for select using (true);
create policy "puppies_write" on public.litter_puppies for insert with check (
  exists (select 1 from public.litters l where l.id = litter_id and l.breeder_id = auth.uid())
);

-- ── MARKETPLACE ─────────────────────────────────────────────────────────────
create policy "listings_select" on public.marketplace_listings for select
  using (status = 'published' or breeder_id = auth.uid() or public.is_admin());
create policy "listings_insert_owner" on public.marketplace_listings for insert with check (
  breeder_id = auth.uid() and public.has_breeder_access()
);
create policy "listings_update_owner" on public.marketplace_listings for update using (breeder_id = auth.uid())
  with check (breeder_id = auth.uid());

create policy "listing_media_select" on public.listing_media for select using (true);
create policy "listing_media_write" on public.listing_media for insert with check (
  exists (select 1 from public.marketplace_listings l where l.id = listing_id and l.breeder_id = auth.uid())
);

-- ── SOCIAL ──────────────────────────────────────────────────────────────────
create policy "posts_select" on public.posts for select using (hidden = false or author_id = auth.uid());
create policy "posts_insert_author" on public.posts for insert with check (author_id = auth.uid());
create policy "posts_update_author" on public.posts for update using (author_id = auth.uid())
  with check (author_id = auth.uid());

create policy "post_media_select" on public.post_media for select using (true);
create policy "post_media_write" on public.post_media for insert with check (
  exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
);

create policy "comments_select" on public.comments for select using (hidden = false or author_id = auth.uid());
create policy "comments_insert_author" on public.comments for insert with check (author_id = auth.uid());
create policy "comments_update_author" on public.comments for update using (author_id = auth.uid())
  with check (author_id = auth.uid());

create policy "likes_select" on public.likes for select using (true);
create policy "likes_insert_self" on public.likes for insert with check (auth.uid() = user_id);
create policy "likes_delete_self" on public.likes for delete using (auth.uid() = user_id);

create policy "collections_self" on public.collections for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "saved_items_select" on public.saved_items for select using (auth.uid() = user_id or public.is_admin());
create policy "saved_items_write" on public.saved_items for insert with check (auth.uid() = user_id);
create policy "saved_items_delete_self" on public.saved_items for delete using (auth.uid() = user_id);

create policy "follows_select" on public.follows for select using (true);
create policy "follows_insert_self" on public.follows for insert with check (auth.uid() = follower_id);
create policy "follows_delete_self" on public.follows for delete using (auth.uid() = follower_id);

-- Concurrency-safe aggregate updates (row-level maintenance by the app, but
-- guarded to the owning row's owner via check).
create or replace function public.toggle_follow(target_user uuid)
returns void language plpgsql security definer as $$
begin
  if exists (select 1 from public.follows where follower_id = auth.uid() and following_type='user' and following_id = target_user) then
    delete from public.follows where follower_id = auth.uid() and following_type='user' and following_id = target_user;
  else
    insert into public.follows (follower_id, following_type, following_id) values (auth.uid(), 'user', target_user);
  end if;
end $$;

-- ── BREEDMATCH ──────────────────────────────────────────────────────────────
create policy "bp_select" on public.breeding_profiles for select using (true);
create policy "bp_insert_owner" on public.breeding_profiles for insert with check (
  owner_id = auth.uid() and public.has_breeder_access()
);
create policy "bp_update_owner" on public.breeding_profiles for update using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
create policy "bp_delete_owner" on public.breeding_profiles for delete using (owner_id = auth.uid());

create policy "bi_select_involved" on public.breeding_inquiries for select using (
  requesting_breeder_id = auth.uid() or receiving_breeder_id = auth.uid() or public.is_admin()
);
create policy "bi_insert_requester" on public.breeding_inquiries for insert with check (
  requesting_breeder_id = auth.uid() and public.has_breeder_access()
);
create policy "bi_update_involved" on public.breeding_inquiries for update using (
  requesting_breeder_id = auth.uid() or receiving_breeder_id = auth.uid()
) with check (
  requesting_breeder_id = auth.uid() or receiving_breeder_id = auth.uid()
);

-- ── MESSAGING ───────────────────────────────────────────────────────────────
create policy "conv_select_participant" on public.conversations for select using (
  exists (select 1 from public.conversation_participants p where p.conversation_id = id and p.user_id = auth.uid())
);

create policy "participants_select" on public.conversation_participants for select using (
  exists (select 1 from public.conversation_participants me where me.conversation_id = conversation_id and me.user_id = auth.uid())
);
create policy "participants_insert" on public.conversation_participants for insert with check (
  user_id = auth.uid()
);

create policy "messages_select" on public.messages for select using (
  exists (select 1 from public.conversation_participants p where p.conversation_id = conversation_id and p.user_id = auth.uid())
);
create policy "messages_insert" on public.messages for insert with check (
  sender_id = auth.uid()
  and exists (select 1 from public.conversation_participants p where p.conversation_id = conversation_id and p.user_id = auth.uid() and p.blocked = false)
);

-- ── NOTIFICATIONS (self only) ───────────────────────────────────────────────
create policy "notif_select_self" on public.notifications for select using (auth.uid() = user_id);
create policy "notif_update_self" on public.notifications for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ── REVIEWS ─────────────────────────────────────────────────────────────────
create policy "reviews_select_visible" on public.reviews for select using (status = 'visible' or author_id = auth.uid());
create policy "reviews_insert_author" on public.reviews for insert with check (author_id = auth.uid());

-- ── REPORTS / MODERATION ────────────────────────────────────────────────────
create policy "reports_select_self_or_admin" on public.reports for select using (
  reporter_id = auth.uid() or public.is_admin()
);
create policy "reports_insert_authenticated" on public.reports for insert with check (reporter_id = auth.uid());

create policy "moderation_select_admin" on public.moderation_actions for select using (public.is_admin());

create policy "verification_select_self" on public.verification_records for select using (
  auth.uid() = user_id or public.is_admin()
);
create policy "verification_insert_self" on public.verification_records for insert with check (auth.uid() = user_id);

-- ── AUDIT / SETTINGS ────────────────────────────────────────────────────────
create policy "audit_admin_only" on public.admin_audit_logs for all using (public.is_admin())
  with check (public.is_admin());
create policy "settings_admin_only" on public.platform_settings for all using (public.is_admin())
  with check (public.is_admin());

-- ── ENTITLEMENTS / ROLES / SUBSCRIPTIONS (admin or self-read, admin-write) ──
create policy "entitlements_select_self" on public.user_entitlements for select using (
  auth.uid() = user_id or public.is_admin()
);
create policy "equip_admin_manage" on public.user_entitlements for all using (public.is_admin())
  with check (public.is_admin());

create policy "roles_select_self" on public.user_roles for select using (auth.uid() = user_id or public.is_admin());

create policy "subs_select_self" on public.subscriptions for select using (
  auth.uid() = user_id or public.is_admin()
);

create policy "refcodes_select_owner" on public.referral_codes for select using (
  auth.uid() = user_id or public.is_ambassador() or public.is_admin()
);
create policy "refcodes_insert_for_ambassador" on public.referral_codes for insert with check (
  public.is_ambassador() or public.is_admin()
);

create policy "referral_clicks_insert" on public.referral_clicks for insert with check (true);
create policy "referral_clicks_select_ownerish" on public.referral_clicks for select using (
  exists (select 1 from public.referral_codes rc where rc.id = referral_code_id and rc.user_id = auth.uid())
  or public.is_admin()
);

create policy "referrals_select_ambassador" on public.referrals for select using (
  ambassador_id = auth.uid() or public.is_admin()
);

create policy "commissions_select_ambassador" on public.ambassador_commissions for select using (
  ambassador_id = auth.uid() or public.is_admin()
);

create policy "payouts_select_ambassador" on public.ambassador_payouts for select using (
  ambassador_id = auth.uid() or public.is_admin()
);

create policy "connect_select_self" on public.stripe_connect_accounts for select using (
  auth.uid() = user_id or public.is_admin()
);

-- ── 3D JOBS ─────────────────────────────────────────────────────────────────
create policy "scan_select_owner" on public.scan_jobs for select using (
  owner_id = auth.uid() or public.is_admin()
  or (approved_by = auth.uid())
);
create policy "scan_insert_owner" on public.scan_jobs for insert with check (owner_id = auth.uid());
create policy "scan_update_owner" on public.scan_jobs for update using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- ── ANALYTICS / FINANCE ─────────────────────────────────────────────────────
create policy "analytics_admin" on public.analytics_events for all using (public.is_admin())
  with check (public.is_admin());

-- ── ADMIN MODERATION (content-level, admin only) ────────────────────────────
create policy "mod_posts_admin" on public.posts for update using (public.is_admin())
  with check (true);
create policy "mod_comments_admin" on public.comments for update using (public.is_admin())
  with check (true);
create policy "mod_listings_admin" on public.marketplace_listings for update using (public.is_admin())
  with check (true);
create policy "mod_dogs_admin" on public.dogs for update using (public.is_admin())
  with check (true);
create policy "mod_profiles_admin" on public.profiles for update using (public.is_admin())
  with check (true);
create policy "mod_likes_admin_delete" on public.likes for delete using (public.is_admin());

-- Concurrency-safe referral click bump (used by the server at attribution)
create or replace function public.increment_referral_code_clicks(p_code_id uuid)
returns void language plpgsql security definer as $$
begin
  update public.referral_codes
    set total_clicks = total_clicks + 1
    where id = p_code_id;
end $$;

create policy "transactions_select_self" on public.transactions for select using (
  buyer_id = auth.uid() or public.is_admin()
);
create policy "transactions_insert_self" on public.transactions for insert with check (buyer_id = auth.uid());

-- ============================================================================
-- SEED: popular breeds
-- ============================================================================
insert into public.breeds (slug, name, "group", description, size, temperament, average_lifespan, energy_level, coat, recognized_by) values
  ('french-bulldog','French Bulldog','Non-Sporting','A small companion dog with a large personality and trademark bat ears.','Small','{affectionate,playful,alert}','10-12 years','Moderate','Short', '{AKC,FCI}'),
  ('golden-retriever','Golden Retriever','Sporting','Friendly, intelligent and devoted. One of the most popular family dogs.', 'Large','{friendly,reliable,eager-to-please}', '10-12 years','High','Long','{AKC,FCI}'),
  ('german-shepherd','German Shepherd','Herding','A confident, courageous and smart working breed.', 'Large','{loyal,confident,courageous}','9-13 years','High','Double','{AKC,FCI}'),
  ('dachshund','Dachshund','Hound','A long-bodied scent hound, brave and tenacious.', 'Small','{curious,brave,clever}','12-16 years','Moderate','Short','{AKC,FCI}'),
  ('poodle','Poodle','Non-Sporting','Highly intelligent and water-loving, available in standard, miniature, and toy.', 'Medium','{active,smart,elegant}','10-18 years','High','Curly','{AKC,FCI}'),
  ('rottweiler','Rottweiler','Working','A robust guardian with a calm, confident demeanor.', 'Large','{loyal,protective,fearless}','9-10 years','Moderate','Short','{AKC,FCI}'),
  ('bulldog','Bulldog','Non-Sporting','A medium-size docile, sturdy dog with a thickset body.', 'Medium','{gentle,sociable,determined}','8-10 years','Low','Short','{AKC,FCI}'),
  ('labrador-retriever','Labrador Retriever','Sporting','America''s favorite, friendly, outgoing and high-energy.', 'Large','{friendly,outgoing,gentle}','10-12 years','High','Short','{AKC,FCI}'),
  ('siberian-husky','Siberian Husky','Working','A medium working sled dog, energetic and mischievous.', 'Medium','{friendly,outgoing,independent}','12-14 years','High','Double','{AKC,FCI}'),
  ('shih-tzu','Shih Tzu','Toy','A small, sturdy toy built to be a house companion.', 'Toy','{affectionate,playful,friendly}','10-16 years','Moderate','Long','{AKC,FCI}'),
  ('boxer','Boxer','Working','A bright, energetic and playful breed with a strong build.', 'Large','{playful,patient,devoted}','10-12 years','High','Short','{AKC,FCI}'),
  ('corgi','Pembroke Welsh Corgi','Herding','A small herding dog known for its foxy face and short legs.', 'Toy','{smart,alert,affectionate}','12-14 years','High','Medium','{AKC,FCI}'),
  ('doberman','Doberman Pinscher','Working','A medium-large, squarely built and elegant guardian.', 'Large','{loyal,fearless,obedient}','10-12 years','High','Short','{AKC,FCI}'),
  ('cavalier','Cavalier King Charles Spaniel','Toy','A graceful, affectionate toy spaniel with a sweet face.', 'Toy','{gentle,affectionate,eager}','12-15 years','Moderate','Medium','{AKC,FCI}'),
  ('beagle','Beagle','Hound','A merry scent hound with a classic bay.', 'Small','{friendly,curious,determined}','12-15 years','High','Short','{AKC,FCI}')
on conflict (slug) do nothing;

-- Platform commission settings bootstrap
insert into public.platform_settings (key, value) values
  ('commission_config', '{"deduction_percent": 0.02}'),
  ('marketing', '{"default_site_url": "https://breedhub.cc"}'),
  ('features', '{"marketplace": true, "breedmatch": true, "flickscan": true}')
on conflict (key) do nothing;

-- Correct any install seeded before the real deployment origin was known. The
-- placeholder domain was never served by BreedHub, so every link built from it
-- was dead — and `on conflict do nothing` above would never repair it.
update public.platform_settings
   set value = jsonb_set(value, '{default_site_url}', '"https://breedhub.cc"')
 where key = 'marketing'
   and value->>'default_site_url' in (
     'https://breedhub.com',
     'https://breedhub.designsbynateh3.workers.dev'
   );