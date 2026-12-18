import { REFERRAL_PROMO_SUFFIX, webBaseUrl } from "./constants";

export type ReferralKind = "standard" | "promo";

export interface ParsedReferral {
  code: string;
  kind: ReferralKind;
  raw: string;
}

/**
 * A referral token can be passed as plain code (`DESTINYW`) or promo code
 * (`DESTINYW-FREE1M`). The promo variant grants the referred user a free
 * month of Breeder access.
 */
export function parseReferralToken(token: string | null | undefined): ParsedReferral | null {
  if (!token) return null;
  const raw = token.trim();
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(raw)) return null;
  if (raw.endsWith(REFERRAL_PROMO_SUFFIX)) {
    const code = raw.slice(0, -REFERRAL_PROMO_SUFFIX.length);
    if (!code) return null;
    return { code, kind: "promo", raw };
  }
  return { code: raw, kind: "standard", raw };
}

/**
 * Build a public referral URL from a referral code.
 *
 * The base defaults to this deployment's configured web origin. Callers must
 * NOT omit it in favour of a hardcoded domain: a referral link that points at a
 * domain the platform does not serve silently breaks attribution, so the
 * ambassador earns nothing and no free month is ever granted.
 */
export function buildReferralUrl(
  code: string,
  kind: ReferralKind,
  baseUrl = webBaseUrl(),
): string {
  const token = kind === "promo" ? `${code}${REFERRAL_PROMO_SUFFIX}` : code;
  return `${baseUrl}/join?ref=${encodeURIComponent(token)}`;
}

/**
 * Apply the suffix to generate a new promo code from an ambassador slug.
 */
export function promoTokenFromCode(code: string): string {
  return `${code}${REFERRAL_PROMO_SUFFIX}`;
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

/**
 * Client-side pre-validation for registration referral field.
 * Real validation happens server side; this only guards obvious typos.
 */
export function validateReferralInput(input: string): boolean {
  return /^[A-Za-z0-9_-]{3,40}$/.test(input.trim());
}

/** A referral code (standard or promo) as returned by `referral_program`. */
export interface ReferralCodeSummary {
  code: string;
  kind: ReferralKind;
}

/** One earned reward from the server-side reward ledger. */
export interface ReferralRewardSummary {
  id: string;
  threshold_index: number;
  qualifying_count: number;
  days_granted: number;
  granted_from: string;
  granted_until: string;
}

/**
 * Read-only referral standing for the signed-in user, computed server-side by
 * the `referral_program` RPC. Clients only ever display these numbers.
 */
export interface ReferralProgram {
  user_id: string;
  threshold: number;
  reward_days: number;
  total_referrals: number;
  qualifying_referrals: number;
  converted_referrals: number;
  remaining_to_next_reward: number;
  free_months_earned: number;
  promotional_until: string | null;
  codes: ReferralCodeSummary[];
  rewards: ReferralRewardSummary[];
}