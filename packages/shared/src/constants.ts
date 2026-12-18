export const APP_NAME = "BreedHub";
export const APP_TAGLINE = "The future of dog breeding & community";

export type Role = "buyer" | "breeder" | "ambassador" | "admin";

export const ROLE_RANK: Record<Role, number> = {
  buyer: 0,
  breeder: 1,
  ambassador: 2,
  admin: 3,
};

export const ROLE_LABELS: Record<Role, string> = {
  buyer: "Dog Lover",
  breeder: "Breeder",
  ambassador: "Ambassador",
  admin: "Admin",
};

export const DEFAULT_BREEDER_PRICE_MONTHLY_USD = 29;
export const DEFAULT_BREEDER_PRICE_ANNUAL_USD = 249;

export const AMBASSADOR_COMMISSION_RATE = 0.6; // Juvie's 60% share of qualifying subscription profit
export const PROMO_FREE_MONTH_DAYS = 30;

/**
 * Breeder referral program. A Breeder earns ONE free month of Breeder access
 * for every `REFERRAL_REWARD_THRESHOLD` qualifying referrals (a referral is
 * qualifying once the referred user holds a live subscription). Promotional
 * free-month referrals never count toward this.
 *
 * These are display defaults only — the authoritative values live in
 * `platform_settings.referral_reward_config` and are applied by the backend.
 */
export const REFERRAL_REWARD_THRESHOLD = 15;
export const REFERRAL_REWARD_DAYS = 30;

export const REFERRAL_STANDARD_SUFFIX = "";
export const REFERRAL_PROMO_SUFFIX = "-FREE1M";

export const LISTING_STATUSES = [
  "draft",
  "pending_review",
  "published",
  "reserved",
  "sold",
  "unavailable",
  "expired",
  "removed",
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  draft: "Draft",
  pending_review: "Pending Review",
  published: "Published",
  reserved: "Reserved",
  sold: "Sold",
  unavailable: "Unavailable",
  expired: "Expired",
  removed: "Removed",
};

export const DOG_BREEDING_STATUSES = [
  "not_available",
  "available_stud",
  "available_female",
  "planned",
  "inquiry_only",
] as const;
export type DogBreedingStatus = (typeof DOG_BREEDING_STATUSES)[number];

export const DOG_BREEDING_STATUS_LABELS: Record<DogBreedingStatus, string> = {
  not_available: "Not Breeding",
  available_stud: "Stud Available",
  available_female: "Breeding Female",
  planned: "Planned Breeding",
  inquiry_only: "Inquiries Only",
};

export const BREEDING_INQUIRY_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "requested_info",
  "conversation",
  "completed",
  "withdrawn",
] as const;
export type BreedingInquiryStatus = (typeof BREEDING_INQUIRY_STATUSES)[number];

/**
 * The buyer → breeder marketplace inquiry pipeline. The breeder advances an
 * inquiry through these states from the Breeder Center; the buyer sees the
 * same status and is notified on every change. `withdrawn` is buyer-only.
 */
export const MARKETPLACE_INQUIRY_STATUSES = [
  "new",
  "reviewing",
  "contacted",
  "approved",
  "declined",
  "reserved",
  "completed",
  "withdrawn",
] as const;
export type MarketplaceInquiryStatus = (typeof MARKETPLACE_INQUIRY_STATUSES)[number];

export const MARKETPLACE_INQUIRY_STATUS_LABELS: Record<MarketplaceInquiryStatus, string> = {
  new: "New",
  reviewing: "Reviewing",
  contacted: "Contacted",
  approved: "Approved",
  declined: "Declined",
  reserved: "Reserved",
  completed: "Completed",
  withdrawn: "Withdrawn",
};

/**
 * States a breeder may set. The buyer's only option is to withdraw, which the
 * `guard_marketplace_inquiry_update` trigger enforces on the server.
 */
export const BREEDER_SETTABLE_INQUIRY_STATUSES = [
  "new",
  "reviewing",
  "contacted",
  "approved",
  "declined",
  "reserved",
  "completed",
] as const;
export type BreederSettableInquiryStatus = (typeof BREEDER_SETTABLE_INQUIRY_STATUSES)[number];

/** Statuses that still need the breeder's attention (used for pipeline counts). */
export const OPEN_INQUIRY_STATUSES: MarketplaceInquiryStatus[] = [
  "new",
  "reviewing",
  "contacted",
];

export const NOTIFICATION_TYPES = [
  "like",
  "comment",
  "follow",
  "message",
  "marketplace",
  "saved_listing",
  "breeding_inquiry",
  "inquiry_response",
  "subscription",
  "referral_conversion",
  "ambassador",
  "account",
  "review",
  "report",
  "admin_alert",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const REPORT_CATEGORIES = [
  "scam",
  "fraud",
  "misrepresentation",
  "animal_welfare",
  "harassment",
  "spam",
  "illegal_activity",
  "copyright",
  "inappropriate",
  "other",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_TARGET_TYPES = [
  "user",
  "dog",
  "listing",
  "post",
  "comment",
  "review",
  "message",
  "breeder",
  "breed",
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const MODERATION_ACTIONS = [
  "dismissed",
  "warning",
  "content_hidden",
  "content_restored",
  "content_removed",
  "account_suspended",
  "account_banned",
] as const;
export type ModerationActionValue = (typeof MODERATION_ACTIONS)[number];

export const SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "incomplete",
  "incomplete_expired",
  "paused",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const CONNECT_STATUSES = [
  "not_started",
  "onboarding",
  "connected",
  "restricted",
  "needs_attention",
] as const;
export type ConnectStatus = (typeof CONNECT_STATUSES)[number];

export const COMMISSION_STATUSES = ["pending", "paid", "voided"] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];

export const STORAGE_BUCKETS = {
  avatars: "avatars",
  dogMedia: "dog-media",
  listingMedia: "listing-media",
  posts: "posts",
  scanInput: "scan-input",
  scanAssets: "scan-assets",
  verificationDocs: "verification-docs",
} as const;

export const SCAN_JOB_STATUSES = [
  "capturing",
  "uploaded",
  "queued",
  "processing",
  "succeeded",
  "failed",
  "approved",
  "rejected",
] as const;
export type ScanJobStatus = (typeof SCAN_JOB_STATUSES)[number];

/**
 * Effective ceiling the storage backend actually accepts, in MB. The current
 * Supabase plan caps a single object at 50 MB, so advertising more than this
 * would promise an upload the backend rejects with a raw storage error.
 * Raise this together with the plan; client guards read it.
 */
export const STORAGE_MAX_OBJECT_MB = 50;
export const MAX_UPLOAD_IMAGE_MB = 15;
export const MAX_UPLOAD_VIDEO_MB = STORAGE_MAX_OBJECT_MB;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
export const ALLOWED_GLB_TYPES = ["model/gltf-binary"];
export const ALLOWED_DOC_TYPES = ["application/pdf", "image/jpeg", "image/png"];

export const COLLECTION_PRESETS = [
  "Favorite Breeds",
  "Dogs I Like",
  "Breeders",
  "Puppies",
  "Potential Breeding Matches",
  "Saved Listings",
] as const;

export const BREED_GROUPS = [
  "Herding",
  "Hound",
  "Non-Sporting",
  "Sporting",
  "Terrier",
  "Toy",
  "Working",
  "Mixed",
] as const;

/**
 * Canonical public web origin for this deployment.
 *
 * This is the base of EVERY shareable BreedHub URL — referral links, QR codes,
 * shared dogs/listings/breeders, and the billing handoff — so it must never be
 * a domain the platform does not actually serve. It is a placeholder only for
 * the case where neither app configured an origin; the real value comes from
 * the deployment's own environment.
 */
export const DEFAULT_WEB_BASE_URL = "https://breedhub.cc";

/**
 * Resolve the web origin at runtime from the host app's configuration.
 *
 * `NEXT_PUBLIC_APP_URL` is inlined into web bundles and
 * `EXPO_PUBLIC_WEB_APP_URL` into mobile bundles. Both are referenced as direct
 * static property accesses because that is the only form Next and Metro can
 * statically replace; each is undefined in the other's bundle by design.
 */
export function webBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.EXPO_PUBLIC_WEB_APP_URL || "";
  return (configured || DEFAULT_WEB_BASE_URL).replace(/\/+$/, "");
}

export const APP_LINKS = {
  webBase: webBaseUrl,
};