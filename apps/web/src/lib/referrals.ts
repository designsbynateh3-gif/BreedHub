import "server-only";
import { getSupabaseAdminServer } from "./supabase-server";
import type { SupabaseServerClient } from "./supabase-server";
import { parseReferralToken, generateHandle, randomCode, normalizeCode, REFERRAL_PROMO_SUFFIX } from "@breedhub/shared";
import { PROMO_FREE_MONTH_DAYS } from "@breedhub/shared";

export interface ReferralResult {
  ok: boolean;
  error?: string;
  referralId?: string;
  kind?: "standard" | "promo";
}

/**
 * Server-side referral attribution.
 * Attaches a referred user to an ambassador's referral code. Runs at signup time
 * via the client (after auth.created) and again at checkout (source of truth).
 * Blocks self-referral and repeated promotional abuse.
 */
export async function attributeReferral(
  referredUserId: string,
  referredEmail: string,
  token: string | null,
): Promise<ReferralResult> {
  if (!token) return { ok: true };
  const parsed = parseReferralToken(token);
  if (!parsed) return { ok: false, error: "Invalid referral code." };

  const admin = getSupabaseAdminServer();

  // Promo codes are stored with the `-FREE1M` suffix on the code column
  // (kind = "promo"); standard codes are stored bare (kind = "standard").
  const searchCode =
    parsed.kind === "promo"
      ? normalizeCode(parsed.code) + REFERRAL_PROMO_SUFFIX
      : normalizeCode(parsed.code);

  const { data: codeRecords } = await admin
    .from("referral_codes")
    .select("*, ambassador:profiles!referral_codes_user_id_fkey(*)")
    .ilike("code", searchCode)
    .in("kind", parsed.kind === "promo" ? ["promo"] : ["standard"])
    .eq("active", true)
    .limit(3);

  const record = codeRecords?.[0];
  if (!record) return { ok: false, error: "Referral code not found." };

  const ambassador = record.ambassador as unknown as { id: string; email: string };
  if (!ambassador || ambassador.id === referredUserId) {
    return { ok: false, error: "You cannot refer yourself." };
  }

  // Redeeming a promo code hands the referred user a REAL free month of Breeder
  // access, so the code must belong to a privileged account (Ambassador or
  // administrator). Checked here as well as at mint time so a code that already
  // exists — minted before this rule, or inserted by hand — still cannot be
  // redeemed to farm free months.
  if (parsed.kind === "promo" && !(await canHoldPromoCode(ambassador.id))) {
    return { ok: false, error: "Referral code not found." };
  }

  // A promo referral may only be applied once per ambassador per person, and a
  // user may only ever receive a single free-month promotion.
  if (parsed.kind === "promo") {
    const { data: existing } = await admin
      .from("referrals")
      .select("id")
      .eq("referred_user_id", referredUserId)
      .eq("kind", "promo");
    if (existing && existing.length > 0) {
      return { ok: false, error: "Promotional free month already used." };
    }
  }

  const { data: inserted, error } = await admin
    .from("referrals")
    .insert({
      ambassador_id: ambassador.id,
      referral_code_id: record.id,
      code: record.code,
      kind: parsed.kind,
      referred_user_id: referredUserId,
      registered_at: new Date().toISOString(),
      conversion_state: "registered",
      self_referral: false,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") return { ok: true, referralId: undefined };
    return { ok: false, error: "Could not attribute referral." };
  }

  await admin.rpc("increment_referral_code_clicks", { p_code_id: record.id });

  if (parsed.kind === "promo") {
    const promoUntil = new Date();
    promoUntil.setDate(promoUntil.getDate() + PROMO_FREE_MONTH_DAYS);
    await admin.from("user_entitlements").upsert(
      {
        user_id: referredUserId,
        promotional_until: promoUntil.toISOString(),
      },
      { onConflict: "user_id" },
    );
    await admin
      .from("referrals")
      .update({
        promo_free_month_started: new Date().toISOString(),
        promo_free_month_expires: promoUntil.toISOString(),
        conversion_state: "trial",
      })
      .eq("id", inserted.id);
  }

  return { ok: true, referralId: inserted.id, kind: parsed.kind };
}

/**
 * May this account hold a promotional (`-FREE1M`) referral code?
 *
 * The promotional link is a *recruiting* capability: whoever holds it can give
 * another person a free month of Breeder access. It belongs to Ambassadors,
 * whose job is exactly that, and to platform administrators. It is deliberately
 * NOT minted for ordinary Buyer/Breeder accounts — otherwise every member could
 * publish a `?ref=<handle>-FREE1M` URL and gift unlimited paid entitlements,
 * which is precisely the "free months through URL parameters" abuse the launch
 * spec forbids. Breeders still earn free months the sanctioned way, through the
 * 15-qualifying-referral reward.
 *
 * Enforced a second time by a database trigger on `referral_codes`, so no code
 * path can mint a promo code for an unprivileged account.
 */
export async function canHoldPromoCode(userId: string): Promise<boolean> {
  const admin = getSupabaseAdminServer();
  const { data } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["ambassador", "admin"])
    .is("revoked_at", null)
    .limit(1);
  return (data ?? []).length > 0;
}

/**
 * Create the user's shareable referral codes if they don't exist yet.
 *
 * Codes are created at signup for every account (not just Ambassadors) so a
 * Breeder's link is stable and already shareable the moment they upgrade — the
 * spec requires every active Breeder to have a working referral link, and a
 * link that changes at upgrade time would break previously shared URLs.
 *
 * The *promotional* code is the exception: it is minted only for accounts that
 * pass `canHoldPromoCode`. The check is re-run on every call, so an account that
 * becomes an Ambassador later gets its promo link the first time this runs after
 * the role is granted.
 */
export async function ensureReferralCodes(userId: string) {
  const admin = getSupabaseAdminServer();
  const { data: profile } = await admin.from("profiles").select("handle, display_name").eq("id", userId).single();
  if (!profile) return;

  const baseCode = normalizeCode(profile.handle || generateHandle(profile.display_name));
  const { data: existing } = await admin.from("referral_codes").select("code, kind").eq("user_id", userId);
  const have = new Set((existing ?? []).map((e) => e.kind));

  if (!have.has("standard")) {
    let code = baseCode;
    const { data: clash } = await admin
      .from("referral_codes")
      .select("id")
      .ilike("code", code)
      .neq("user_id", userId);
    if (clash && clash.length > 0) code = `${baseCode}${randomCode(2)}`;
    await admin.from("referral_codes").insert({ user_id: userId, code, kind: "standard" });
  }
  if (!have.has("promo") && (await canHoldPromoCode(userId))) {
    await admin.from("referral_codes").insert({
      user_id: userId,
      code: `${baseCode}-FREE1M`,
      kind: "promo",
    });
  }
}

/**
 * The signed-in user's referral standing: their codes, how many referrals are
 * qualifying, and how far they are from the next earned free month.
 *
 * Every number here is computed by the `referral_program` RPC on the server.
 * The client only renders it — there is no client-side counter to manipulate.
 */
export async function getReferralProgram(client: SupabaseServerClient, userId: string) {
  // Make sure the codes exist before reporting on them — a Breeder who has
  // never visited this screen still has a link waiting for them.
  await ensureReferralCodes(userId);

  const { data, error } = await client.rpc("referral_program", { p_user_id: userId });
  if (error) {
    return { ok: false as const, error: error.message };
  }
  return { ok: true as const, program: data };
}