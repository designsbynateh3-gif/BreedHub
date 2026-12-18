import type {
  Role,
  ListingStatus,
  DogBreedingStatus,
  BreedingInquiryStatus,
  MarketplaceInquiryStatus,
  NotificationType,
  ReportCategory,
  ReportTargetType,
  ModerationActionValue,
  SubscriptionStatus,
  ConnectStatus,
  CommissionStatus,
  ScanJobStatus,
} from "./constants";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Profile {
  id: string;
  created_at: string;
  updated_at: string;
  email: string;
  display_name: string;
  handle: string;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string | null;
  location: string | null;
  role: Role;
  onboarded: boolean;
  kennel_name: string | null;
  website: string | null;
  years_breeding: number | null;
  primary_breeds: string[] | null;
  /** Breeds the user asked to see more of, captured during onboarding.
   *  Lower-cased and de-duplicated by a database trigger. */
  interests: string[];
  /** How far the user is willing to look, in miles. Honoured by discovery. */
  browsing_distance_miles: number;
  /** Extensible browsing preferences (sort, availability, size, etc.). */
  browsing_preferences: Json;
  /** Health testing / registry claims the breeder declares about their own
   *  program. Self-reported — NOT BreedHub verification (see
   *  `verification_state`). */
  health_declarations: string[];
  verification_state: "none" | "pending" | "verified" | "expired";
  notification_settings: Json;
  privacy_settings: Json;
  banned: boolean;
  suspended_until: string | null;
}

/**
 * A profile as a NON-admin client may read it.
 *
 * `email`, `banned`, and `suspended_until` are deliberately absent: they are PII
 * and moderation state, and the database does NOT grant those columns to the
 * `anon` or `authenticated` roles (see the profile column-privacy migration).
 * Server-side code that needs them uses the service-role client and the full
 * `Profile` type. Modelling them as absent — rather than nullable — turns a
 * stray client read into a compile error instead of a silent `undefined`.
 */
export type ClientProfile = Omit<Profile, "email" | "banned" | "suspended_until">;

/** The public storefront fields of a profile — what signed-out visitors see. */
export type PublicProfile = Pick<
  Profile,
  | "id"
  | "handle"
  | "display_name"
  | "avatar_url"
  | "cover_url"
  | "bio"
  | "role"
  | "location"
  | "kennel_name"
  | "website"
  | "years_breeding"
  | "primary_breeds"
  | "health_declarations"
  | "verification_state"
  | "created_at"
>;

export interface UserEntitlement {
  user_id: string;
  permanent_breeder: boolean;
  permanent_ambassador: boolean;
  permanent_admin: boolean;
  promotional_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface AmbassadorProfile {
  id: string;
  created_at: string;
  updated_at: string;
  user_id: string;
  status: "active" | "paused" | "ended";
  commission_percent: number;
  onboarded_at: string | null;
  marketing_opt_in: boolean;
  notes: string | null;
  meta: Json | null;
}

/** An administrator-created, single-use, expiring role invitation. */
export interface RoleEnrollment {
  id: string;
  created_at: string;
  updated_at: string;
  role: "breeder" | "ambassador" | "admin";
  email: string;
  /** SHA-256 of the one-time token. The raw token is never stored. */
  token_hash: string;
  status: "pending" | "claimed" | "revoked" | "expired";
  invited_by: string | null;
  claimed_by: string | null;
  claimed_at: string | null;
  expires_at: string;
  note: string | null;
  meta: Json | null;
}

/** One earned Breeder referral reward (an awarded free month). */
export interface ReferralReward {
  id: string;
  created_at: string;
  breeder_id: string;
  reward_type: "free_month";
  threshold_index: number;
  qualifying_count: number;
  days_granted: number;
  granted_from: string;
  granted_until: string;
  source: "referral_threshold" | "admin_grant";
  note: string | null;
}

export interface UserRoleRecord {
  user_id: string;
  role: Role;
  source: "subscription" | "grant" | "promotion" | "system";
  granted_at: string;
  revoked_at: string | null;
  meta: Json | null;
}

export interface Subscription {
  id: string;
  created_at: string;
  updated_at: string;
  user_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: "monthly" | "annual";
  status: SubscriptionStatus;
  price_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_end: string | null;
  canceled_at: string | null;
  cancel_at_period_end: boolean;
  referral_id: string | null;
  qualifies_ambassador: boolean;
}

export interface SubscriptionEvent {
  id: string;
  created_at: string;
  user_id: string;
  event_type: string;
  stripe_event_id: string;
  payload: Json;
}

export interface ReferralCode {
  id: string;
  created_at: string;
  user_id: string;
  code: string;
  kind: "standard" | "promo";
  active: boolean;
  total_clicks: number;
}

export interface ReferralClick {
  id: string;
  created_at: string;
  referral_code_id: string;
  ip_hash: string | null;
  referrer: string | null;
  utm_source: string | null;
  converted: boolean;
}

export interface Referral {
  id: string;
  created_at: string;
  ambassador_id: string;
  referral_code_id: string;
  code: string;
  kind: "standard" | "promo";
  referred_user_id: string;
  registered_at: string;
  subscription_activated_at: string | null;
  promo_free_month_started: string | null;
  promo_free_month_expires: string | null;
  stripe_subscription_id: string | null;
  conversion_state: "registered" | "trial" | "converted" | "churned";
  self_referral: boolean;
}

export interface AmbassadorCommission {
  id: string;
  created_at: string;
  ambassador_id: string;
  referral_id: string;
  subscription_id: string;
  customer_id: string;
  gross_amount_cents: number;
  qualifying_amount_cents: number;
  deductions_cents: number;
  commission_percent: number;
  commission_amount_cents: number;
  currency: string;
  accounting_period: string;
  status: CommissionStatus;
  paid_at: string | null;
  payout_id: string | null;
}

export interface AmbassadorPayout {
  id: string;
  created_at: string;
  ambassador_id: string;
  status: string;
  amount_cents: number;
  currency: string;
  payout_date: string | null;
  stripe_payout_id: string | null;
  period_start: string;
  period_end: string;
}

export interface StripeConnectAccount {
  id: string;
  created_at: string;
  updated_at: string;
  user_id: string;
  stripe_connect_account_id: string | null;
  status: ConnectStatus;
  onboarding_complete: boolean;
  details: Json;
}

export interface Breed {
  id: string;
  slug: string;
  name: string;
  group: string;
  description: string | null;
  image_url: string | null;
  size: string | null;
  temperament: string[] | null;
  average_lifespan: string | null;
  energy_level: string | null;
  coat: string | null;
  recognized_by: string[] | null;
  is_active: boolean;
}

export interface Dog {
  id: string;
  created_at: string;
  updated_at: string;
  owner_id: string;
  name: string;
  breed_id: string | null;
  breed_text: string | null;
  sex: "male" | "female";
  birth_date: string | null;
  age_text: string | null;
  description: string | null;
  temperament: string[] | null;
  size: string | null;
  coat: string | null;
  color: string | null;
  registration_number: string | null;
  breeding_status: DogBreedingStatus;
  breeding_fee_cents: number | null;
  is_stud: boolean;
  is_breeding_female: boolean;
  health_verified: boolean;
  microchipped: boolean;
  availability: string | null;
  facebook: string | null;
  instagram: string | null;
  website: string | null;
  public: boolean;
  deleted_at: string | null;
}

export interface DogMedia {
  id: string;
  dog_id: string;
  kind: "photo" | "video" | "3d";
  url: string;
  thumb_url: string | null;
  sort_order: number;
  uploader_id: string;
  created_at: string;
  meta: Json | null;
}

export interface DogHealthRecord {
  id: string;
  dog_id: string;
  record_type: string;
  provider: string | null;
  result: string | null;
  status: "breeder_provided" | "pending_verification" | "verified" | "expired" | "not_provided";
  verified_at: string | null;
  document_url: string | null;
  date_done: string | null;
  created_at: string;
}

export interface DogTestingRecord {
  id: string;
  dog_id: string;
  test_name: string;
  result: string | null;
  status: "breeder_provided" | "pending_verification" | "verified" | "expired" | "not_provided";
  certificate_url: string | null;
  date_done: string | null;
  created_at: string;
}

export interface DogPedigreeRecord {
  id: string;
  dog_id: string;
  ancestor_name: string;
  role: "sire" | "dam" | "grandsire" | "granddam" | "other";
  registration_number: string | null;
  created_at: string;
}

export interface DogParentRelationship {
  id: string;
  dog_id: string;
  parent_dog_id: string;
  role: "sire" | "dam";
  created_at: string;
}

export interface Litter {
  id: string;
  created_at: string;
  updated_at: string;
  breeder_id: string;
  breed_id: string | null;
  breed_text: string | null;
  sire_id: string | null;
  dam_id: string | null;
  expected_birth_date: string | null;
  actual_birth_date: string | null;
  num_puppies: number | null;
  available_puppies: number | null;
  reserved_puppies: number | null;
  sold_puppies: number | null;
  description: string | null;
  photo_url: string | null;
  breeder_notes: string | null;
  base_price_cents: number | null;
  status: string;
}

export interface LitterPuppy {
  id: string;
  created_at: string;
  litter_id: string;
  dog_id: string | null;
  name: string | null;
  sex: "male" | "female" | null;
  color: string | null;
  status: "available" | "reserved" | "sold";
  price_cents: number | null;
}

export interface MarketplaceListing {
  id: string;
  created_at: string;
  updated_at: string;
  breeder_id: string;
  dog_id: string | null;
  title: string;
  breed_id: string | null;
  breed_text: string | null;
  sex: "male" | "female" | null;
  age_text: string | null;
  price_cents: number;
  currency: string;
  availability: string | null;
  status: ListingStatus;
  description: string | null;
  location: string | null;
  deposit_required_cents: number | null;
  has_3d: boolean;
  published_at: string | null;
  expires_at: string | null;
  removed_at: string | null;
  removed_by: string | null;
  views: number;
  saved_count: number;
  health_summary: Json | null;
  policies: Json | null;
}

export interface ListingMedia {
  id: string;
  listing_id: string;
  kind: "photo" | "video" | "3d";
  url: string;
  thumb_url: string | null;
  sort_order: number;
  created_at: string;
}

export interface Post {
  id: string;
  created_at: string;
  updated_at: string;
  author_id: string;
  text: string;
  kind: "photo" | "video" | "text" | "litter" | "breeding";
  dog_id: string | null;
  litter_id: string | null;
  like_count: number;
  comment_count: number;
  share_count: number;
  save_count: number;
  hidden: boolean;
}

export interface PostMedia {
  id: string;
  post_id: string;
  kind: "photo" | "video";
  url: string;
  thumb_url: string | null;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface Comment {
  id: string;
  created_at: string;
  post_id: string;
  author_id: string;
  text: string;
  hidden: boolean;
}

export interface Like {
  id: string;
  created_at: string;
  user_id: string;
  target_type: "post" | "dog" | "listing" | "comment";
  target_id: string;
}

export interface SavedItem {
  id: string;
  created_at: string;
  user_id: string;
  target_type: "dog" | "listing" | "breeder" | "post" | "breed" | "breeding_candidate";
  target_id: string;
  collection_id: string | null;
}

export interface Collection {
  id: string;
  created_at: string;
  user_id: string;
  name: string;
  is_preset: boolean;
  icon: string | null;
}

export interface Follow {
  id: string;
  created_at: string;
  follower_id: string;
  following_type: "user" | "breed";
  following_id: string;
}

export interface BreedingProfile {
  id: string;
  created_at: string;
  updated_at: string;
  dog_id: string;
  owner_id: string;
  breed_id: string | null;
  sex: "male" | "female";
  age_text: string | null;
  location: string | null;
  preferred_distance_miles: number | null;
  pedigree: Json | null;
  health_testing: Json | null;
  temperament: string[] | null;
  size: string | null;
  coat: string | null;
  color: string | null;
  breeding_history: Json | null;
  offspring_info: Json | null;
  breeding_fee_cents: number | null;
  availability: "available" | "planned" | "unavailable" | "inquiry_only";
  is_stud: boolean;
  is_female_available: boolean;
  active: boolean;
}

export interface BreedingInquiry {
  id: string;
  created_at: string;
  updated_at: string;
  requesting_breeder_id: string;
  requesting_dog_id: string | null;
  receiving_breeder_id: string;
  proposed_dog_id: string | null;
  message: string | null;
  location: string | null;
  availability: string | null;
  proposed_fee_cents: number | null;
  testing_information: Json | null;
  status: BreedingInquiryStatus;
  responded_at: string | null;
}

/**
 * A buyer → breeder marketplace inquiry. Distinct from `BreedingInquiry`,
 * which is the breeder-to-breeder BreedMatch request. Both share the messaging
 * system: `conversation_id` points at the canonical thread.
 */
export interface MarketplaceInquiry {
  id: string;
  created_at: string;
  updated_at: string;
  buyer_id: string;
  breeder_id: string;
  listing_id: string | null;
  dog_id: string | null;
  litter_id: string | null;
  message: string;
  phone: string | null;
  status: MarketplaceInquiryStatus;
  breeder_note: string | null;
  responded_at: string | null;
  conversation_id: string | null;
}

export interface Conversation {
  id: string;
  created_at: string;
  updated_at: string;
  context_type: "listing" | "dog" | "breeding_inquiry" | "general" | null;
  context_id: string | null;
  last_message_at: string | null;
}

export interface ConversationParticipant {
  conversation_id: string;
  user_id: string;
  joined_at: string;
  last_read_at: string | null;
  muted: boolean;
  blocked: boolean;
}

export interface Message {
  id: string;
  created_at: string;
  conversation_id: string;
  sender_id: string;
  text: string | null;
  attachment_url: string | null;
  attachment_kind: string | null;
  status: "sent" | "delivered" | "read";
  reported: boolean;
  hidden: boolean;
}

export interface Notification {
  id: string;
  created_at: string;
  user_id: string;
  type: NotificationType;
  actor_id: string | null;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  data: Json | null;
}

export interface Review {
  id: string;
  created_at: string;
  updated_at: string;
  subject_id: string;
  author_id: string;
  listing_id: string | null;
  rating: number;
  text: string;
  verified_interaction: boolean;
  status: "pending" | "visible" | "hidden" | "removed";
}

export interface Report {
  id: string;
  created_at: string;
  reporter_id: string;
  target_type: ReportTargetType;
  target_id: string;
  category: ReportCategory;
  description: string | null;
  status: "open" | "reviewing" | "resolved" | "dismissed";
  assigned_to: string | null;
  resolved_at: string | null;
}

export interface ModerationAction {
  id: string;
  created_at: string;
  admin_id: string;
  action: ModerationActionValue;
  target_type: ReportTargetType;
  target_id: string;
  report_id: string | null;
  note: string | null;
  meta: Json | null;
}

export interface VerificationRecord {
  id: string;
  created_at: string;
  user_id: string;
  kind: string;
  status: "pending" | "approved" | "rejected" | "expired";
  document_url: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
}

export interface AdminAuditLog {
  id: string;
  created_at: string;
  admin_id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  diff: Json | null;
  meta: Json | null;
}

export interface PlatformSetting {
  key: string;
  value: Json;
  updated_by: string | null;
  updated_at: string;
}

export interface ScanJob {
  id: string;
  created_at: string;
  updated_at: string;
  dog_id: string | null;
  listing_id: string | null;
  owner_id: string;
  status: ScanJobStatus;
  frame_count: number;
  provider: string | null;
  provider_job_id: string | null;
  input_bucket: string;
  output_url: string | null;
  thumb_url: string | null;
  error: string | null;
  approved_by: string | null;
  approved_at: string | null;
}

export interface AnalyticEvent {
  id: string;
  created_at: string;
  event: string;
  user_id: string | null;
  session_id: string | null;
  meta: Json | null;
}

export interface Transaction {
  id: string;
  created_at: string;
  listing_id: string;
  buyer_id: string;
  amount_cents: number;
  currency: string;
  type: "inquiry" | "reservation" | "deposit" | "purchase" | "refund" | "cancel";
  status: string;
  stripe_payment_intent_id: string | null;
  confirmed: boolean;
}

type Mapped<T> = { [K in keyof T]: T[K] };
type TableConfig<T> = { Row: Mapped<T>; Insert: Partial<Mapped<T>>; Update: Partial<Mapped<T>>; Relationships: never[] };

export interface Database {
  public: {
    Tables: {
      profiles: TableConfig<Profile>;
      user_entitlements: TableConfig<UserEntitlement>;
      user_roles: TableConfig<UserRoleRecord>;
      subscriptions: TableConfig<Subscription>;
      subscription_events: TableConfig<SubscriptionEvent>;
      referral_codes: TableConfig<ReferralCode>;
      referral_clicks: TableConfig<ReferralClick>;
      referrals: TableConfig<Referral>;
      ambassador_commissions: TableConfig<AmbassadorCommission>;
      ambassador_payouts: TableConfig<AmbassadorPayout>;
      stripe_connect_accounts: TableConfig<StripeConnectAccount>;
      breeds: TableConfig<Breed>;
      dogs: TableConfig<Dog>;
      dog_media: TableConfig<DogMedia>;
      dog_health_records: TableConfig<DogHealthRecord>;
      dog_testing_records: TableConfig<DogTestingRecord>;
      dog_pedigree_records: TableConfig<DogPedigreeRecord>;
      dog_parent_relationships: TableConfig<DogParentRelationship>;
      litters: TableConfig<Litter>;
      litter_puppies: TableConfig<LitterPuppy>;
      marketplace_listings: TableConfig<MarketplaceListing>;
      listing_media: TableConfig<ListingMedia>;
      posts: TableConfig<Post>;
      post_media: TableConfig<PostMedia>;
      comments: TableConfig<Comment>;
      likes: TableConfig<Like>;
      saved_items: TableConfig<SavedItem>;
      collections: TableConfig<Collection>;
      follows: TableConfig<Follow>;
      breeding_profiles: TableConfig<BreedingProfile>;
      breeding_inquiries: TableConfig<BreedingInquiry>;
      marketplace_inquiries: TableConfig<MarketplaceInquiry>;
      conversations: TableConfig<Conversation>;
      conversation_participants: TableConfig<ConversationParticipant>;
      messages: TableConfig<Message>;
      notifications: TableConfig<Notification>;
      reviews: TableConfig<Review>;
      reports: TableConfig<Report>;
      moderation_actions: TableConfig<ModerationAction>;
      verification_records: TableConfig<VerificationRecord>;
      admin_audit_logs: TableConfig<AdminAuditLog>;
      platform_settings: TableConfig<PlatformSetting>;
      scan_jobs: TableConfig<ScanJob>;
      analytics_events: TableConfig<AnalyticEvent>;
      transactions: TableConfig<Transaction>;
      ambassador_profiles: TableConfig<AmbassadorProfile>;
      role_enrollments: TableConfig<RoleEnrollment>;
      referral_rewards: TableConfig<ReferralReward>;
    };
    Views: {
      user_entitlement: { Row: Mapped<{ user_id: string; role: Role; has_breeder: boolean; has_ambassador: boolean; has_admin: boolean; is_buyer: boolean }>; Insert: never; Update: never; Relationships: never[] };
    };
    Functions: {
      get_entitlement: { Args: Record<string, never>; Returns: { role: Role } };
      increment_referral_code_clicks: { Args: { p_code_id: string }; Returns: void };
      apply_referral: { Args: { p_user_id: string; p_code_id: string }; Returns: unknown };
      ensure_conversation: {
        Args: { p_recipient: string; p_context_type?: string; p_context_id?: string | null };
        Returns: string;
      };
      mark_conversation_read: {
        Args: { p_conversation: string };
        Returns: void;
      };
      unread_conversation_counts: {
        Args: Record<string, never>;
        Returns: Array<{ conversation_id: string; unread: number; last_read_at: string | null }>;
      };
      provision_role_from_enrollment: {
        Args: { p_user_id: string; p_enrollment_id: string };
        Returns: { ok: boolean; role: Role; user_id: string; enrollment_id: string };
      };
      user_reputation: {
        Args: { p_user_id: string };
        Returns: {
          user_id: string;
          count: number;
          average: number;
          distribution: Record<string, number>;
        };
      };
      has_breedhub_interaction: {
        Args: { p_a: string; p_b: string };
        Returns: boolean;
      };
      referral_program: {
        Args: { p_user_id?: string | null };
        Returns: {
          user_id: string;
          threshold: number;
          reward_days: number;
          total_referrals: number;
          qualifying_referrals: number;
          converted_referrals: number;
          remaining_to_next_reward: number;
          free_months_earned: number;
          promotional_until: string | null;
          codes: Array<{ code: string; kind: "standard" | "promo" }>;
          rewards: Array<{
            id: string;
            threshold_index: number;
            qualifying_count: number;
            days_granted: number;
            granted_from: string;
            granted_until: string;
          }>;
        };
      };
    };
  };
}