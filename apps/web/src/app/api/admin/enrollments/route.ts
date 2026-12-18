import { NextResponse } from "next/server";
import { authenticateRequest, getAuthenticatedContext } from "@/lib/server-auth";
import type { AuthedContext, RequestIdentity } from "@/lib/server-auth";
import { createRoleEnrollment } from "@/lib/provisioning";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type EnrollmentRole = "breeder" | "ambassador" | "admin";

/**
 * Create a role invitation. Admin-only, enforced server-side against the
 * caller's real entitlement — never against a client-supplied flag.
 *
 * The raw token is returned exactly once, in this response. It is stored only
 * as a hash, so it cannot be recovered later; the inviter must share it (or the
 * generated join link) now.
 */
type AdminGate =
  | { ok: false; response: NextResponse }
  | { ok: true; identity: RequestIdentity; ctx: AuthedContext };

async function requireAdmin(request: Request): Promise<AdminGate> {
  const identity = await authenticateRequest(request);
  if (!identity) {
    return { ok: false, response: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  }

  const ctx = await getAuthenticatedContext().catch(() => null);
  if (!ctx || !ctx.entitlement.hasAdmin || ctx.userId !== identity.userId) {
    return { ok: false, response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  }
  return { ok: true, identity, ctx };
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    role?: EnrollmentRole;
    email?: string;
    note?: string;
    expiresInDays?: number;
  };

  if (!body.role || !["breeder", "ambassador", "admin"].includes(body.role)) {
    return NextResponse.json({ error: "A valid role is required." }, { status: 400 });
  }
  if (!body.email) {
    return NextResponse.json({ error: "An email address is required." }, { status: 400 });
  }
  // Buyer is never enrollable — it is the default for every account.
  if ((body.role as string) === "buyer") {
    return NextResponse.json({ error: "Buyer access is granted by default." }, { status: 400 });
  }

  const result = await createRoleEnrollment({
    role: body.role,
    email: body.email,
    invitedBy: auth.identity.userId,
    note: body.note ?? null,
    expiresInDays: body.expiresInDays,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    enrollmentId: result.enrollmentId,
    role: result.role,
    email: result.email,
    // Display-once. The inviter sends this to the invitee.
    token: result.token,
    redeemUrl: `/onboarding/ambassador?invite=${encodeURIComponent(result.token ?? "")}`,
  });
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const { data } = await auth.ctx.adminClient
    .from("role_enrollments")
    .select("id, role, email, status, created_at, expires_at, claimed_at, note")
    .order("created_at", { ascending: false })
    .limit(100);

  return NextResponse.json({ enrollments: data ?? [] });
}
