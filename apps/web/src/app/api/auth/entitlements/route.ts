import { NextResponse } from "next/server";
import { getSupabaseAdminServer } from "@/lib/supabase-server";
import { authenticateRequest } from "@/lib/server-auth";
import { attributeReferral, ensureReferralCodes } from "@/lib/referrals";
import { recordAnalytics } from "@/lib/activity";
import { generateHandle, randomCode, slugify } from "@breedhub/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Idempotent account initialisation, called once after signup from the website
 * and the mobile apps.
 *
 * SECURITY — this route previously trusted `userId` and `email` from the request
 * body, which meant anyone could POST `{ userId: <self>, email: <seed admin
 * email> }` and grant themselves Admin. Identity now comes ONLY from the
 * verified session (cookie) or Bearer token. The body may supply a display name
 * and a referral token; it may never supply an identity or a role.
 */
export async function POST(request: Request) {
  const identity = await authenticateRequest(request);
  if (!identity) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    referralToken?: string | null;
    name?: string;
  };

  const { userId, email } = identity;
  const admin = getSupabaseAdminServer();

  const { data: existing } = await admin
    .from("profiles")
    .select("id, role, onboarded")
    .eq("id", userId)
    .maybeSingle();

  if (!existing) {
    const displayName = body.name?.trim() || email.split("@")[0] || "New User";
    const baseHandle = (slugify(displayName).slice(0, 20) || generateHandle(email)).toLowerCase();

    // `profiles.handle` is UNIQUE. Treating every 23505 as "this account already
    // has a profile" was wrong: when the collision was on the HANDLE, a
    // brand-new account was left with no profile row at all, so onboarding had
    // nothing to load and every server-side provisioning path failed with
    // `profile_missing` (which is exactly how an Ambassador invitation claims
    // breaks). Retry with a disambiguated handle; only a genuine replay for this
    // same user id counts as "already exists".
    let created = false;
    for (let attempt = 0; attempt < 4 && !created; attempt += 1) {
      const handle = attempt === 0 ? baseHandle : `${baseHandle}-${randomCode(2).toLowerCase()}`;
      const { error: insertError } = await admin.from("profiles").insert({
        id: userId,
        email,
        display_name: displayName,
        handle,
        role: "buyer",
        onboarded: false,
      });
      if (!insertError) {
        created = true;
        break;
      }
      if (insertError.code !== "23505") {
        return NextResponse.json({ error: "Could not initialize profile." }, { status: 500 });
      }
      const { data: now } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
      if (now) {
        created = true;
        break;
      }
    }
    if (!created) {
      return NextResponse.json({ error: "Could not initialize profile." }, { status: 500 });
    }
  }
  // An existing profile is deliberately left alone: this route must never
  // demote a Breeder/Ambassador/Admin back to `buyer` on a repeat call.

  // Every account gets shareable referral codes up front so a Breeder's link is
  // already valid (and already shared in the wild) the moment they upgrade.
  await ensureReferralCodes(userId);

  // Referral attribution is server-side and blocks self-referral as well as a
  // second promotional free month for the same user.
  const referral = await attributeReferral(userId, email, body.referralToken ?? null);

  await recordAnalytics({
    event: "registration",
    userId,
    meta: { referral_token: body.referralToken || null, referral },
  });

  return NextResponse.json({
    ok: true,
    role: existing?.role ?? "buyer",
    referral,
  });
}
