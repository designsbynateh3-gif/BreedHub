import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getSupabaseAdminServer } from "./supabase-server";
import { ensureReferralCodes } from "./referrals";
import type { RequestIdentity } from "./server-auth";
import type { Role } from "@breedhub/shared";

/**
 * Enrollment-based role provisioning.
 *
 * A role above Buyer (Breeder comp, Ambassador, Admin) is never granted by an
 * email allowlist or a client request. An administrator creates an enrollment
 * invitation; the invited person redeems its one-time token from the app that
 * belongs to that role (the Ambassador app for Juvie, the Admin app for Nate).
 *
 * The raw token is returned exactly once at creation and is stored only as a
 * SHA-256 hash, so neither a database leak nor an admin's read access can be
 * used to impersonate a pending invitation.
 */

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export interface CreateEnrollmentInput {
  role: Exclude<Role, "buyer">;
  email: string;
  invitedBy: string;
  note?: string | null;
  /** Days until the invitation expires. Defaults to 30. */
  expiresInDays?: number;
}

export interface CreateEnrollmentResult {
  ok: boolean;
  error?: string;
  enrollmentId?: string;
  /** Shown to the inviter once. Never retrievable again. */
  token?: string;
  email?: string;
  role?: Role;
}

export async function createRoleEnrollment(
  input: CreateEnrollmentInput,
): Promise<CreateEnrollmentResult> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { ok: false, error: "A valid email address is required." };
  }

  const admin = getSupabaseAdminServer();

  // Only one live invitation per email + role.
  const { data: pending } = await admin
    .from("role_enrollments")
    .select("id")
    .ilike("email", email)
    .eq("role", input.role)
    .eq("status", "pending")
    .limit(1);
  if (pending && pending.length > 0) {
    return { ok: false, error: `A pending ${input.role} invitation already exists for that email.` };
  }

  const token = randomBytes(32).toString("base64url");
  const days = Math.max(1, Math.min(input.expiresInDays ?? 30, 365));
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await admin
    .from("role_enrollments")
    .insert({
      role: input.role,
      email,
      token_hash: hashToken(token),
      status: "pending",
      invited_by: input.invitedBy,
      expires_at: expiresAt,
      note: input.note ?? null,
    })
    .select("id")
    .single();

  if (error) {
    return { ok: false, error: "Could not create the invitation." };
  }

  return { ok: true, enrollmentId: data.id, token, email, role: input.role };
}

export interface ClaimEnrollmentResult {
  ok: boolean;
  error?: string;
  role?: Role;
}

/**
 * Redeem an invitation for the *signed-in* account. The identity is always the
 * verified session identity — the caller cannot nominate whose account gets the
 * role.
 */
export async function claimRoleEnrollment(
  identity: RequestIdentity,
  token: string,
): Promise<ClaimEnrollmentResult> {
  const raw = (token ?? "").trim();
  if (raw.length < 16) {
    return { ok: false, error: "Invitation code is not valid." };
  }

  const admin = getSupabaseAdminServer();
  const tokenHash = hashToken(raw);

  const { data: enrollment } = await admin
    .from("role_enrollments")
    .select("id, role, email, status, expires_at, token_hash")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!enrollment) {
    return { ok: false, error: "Invitation code is not valid." };
  }

  // Constant-time confirmation that the stored hash matches; the DB lookup
  // above already matched, this guards against a timing side channel.
  const stored = Buffer.from(enrollment.token_hash, "utf8");
  const computed = Buffer.from(tokenHash, "utf8");
  if (stored.length !== computed.length || !timingSafeEqual(stored, computed)) {
    return { ok: false, error: "Invitation code is not valid." };
  }

  if (enrollment.status === "claimed") {
    return { ok: false, error: "This invitation has already been used." };
  }
  if (enrollment.status === "revoked") {
    return { ok: false, error: "This invitation has been revoked." };
  }
  if (enrollment.status !== "pending") {
    return { ok: false, error: "This invitation is no longer valid." };
  }
  if (new Date(enrollment.expires_at).getTime() <= Date.now()) {
    return { ok: false, error: "This invitation has expired." };
  }
  // A BOUND invitation must belong to the account making the request. An OPEN
  // invitation (email is null) is a single-use bearer token: the RPC consumes it
  // under a row lock, so the first account to redeem it wins and no second
  // account can ever use it.
  if (enrollment.email && enrollment.email.toLowerCase() !== identity.email.toLowerCase()) {
    return {
      ok: false,
      error: "Sign in with the email address this invitation was sent to.",
    };
  }

  // The RPC re-verifies email, expiry and status atomically and under a row
  // lock, so a replay cannot grant a second role.
  const { data, error } = await admin.rpc("provision_role_from_enrollment", {
    p_user_id: identity.userId,
    p_enrollment_id: enrollment.id,
  });

  if (error) {
    const message = error.message ?? "";
    if (message.includes("enrollment_email_mismatch")) {
      return { ok: false, error: "Sign in with the email address this invitation was sent to." };
    }
    if (message.includes("enrollment_already_claimed")) {
      return { ok: false, error: "This invitation has already been used." };
    }
    if (message.includes("enrollment_expired")) {
      return { ok: false, error: "This invitation has expired." };
    }
    if (message.includes("profile_missing")) {
      return { ok: false, error: "Your profile is not ready yet. Try again in a moment." };
    }
    return { ok: false, error: "Could not activate this invitation." };
  }

  const role = (enrollment.role as Role) ?? "buyer";

  // Juvie's referral infrastructure must exist the moment she lands in her
  // Ambassador Center, so her links and QR code work immediately.
  if (role === "ambassador") {
    await ensureReferralCodes(identity.userId);
  }

  void data;
  return { ok: true, role };
}
