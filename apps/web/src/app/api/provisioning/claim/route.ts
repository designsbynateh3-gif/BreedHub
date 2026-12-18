import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server-auth";
import { claimRoleEnrollment } from "@/lib/provisioning";
import { recordAnalytics } from "@/lib/activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Redeem a role invitation (Ambassador, Admin, or comped Breeder).
 *
 * This is the endpoint the Ambassador app's dedicated onboarding calls after
 * creating Juvie's account: it provisions the Ambassador role, the permanent
 * complimentary Breeder entitlement, the Ambassador profile, the referral
 * infrastructure, and the Stripe Connect placeholder — all server-side, all
 * idempotent, all audited.
 *
 * Identity comes from the verified session/token only.
 */
export async function POST(request: Request) {
  const identity = await authenticateRequest(request);
  if (!identity) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { token?: string };
  if (!body.token) {
    return NextResponse.json({ error: "An invitation code is required." }, { status: 400 });
  }

  const result = await claimRoleEnrollment(identity, body.token);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  await recordAnalytics({
    event: "role_enrollment_claimed",
    userId: identity.userId,
    meta: { role: result.role },
  });

  return NextResponse.json({ ok: true, role: result.role });
}
