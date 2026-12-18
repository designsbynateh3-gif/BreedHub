import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server-auth";
import { getSupabaseAdminServer } from "@/lib/supabase-server";

export const runtime = "nodejs";

/**
 * Self-service account deletion.
 *
 * The website's Settings screen previously told users to email support "for
 * now", which is a dead end in a production product: a real user must be able
 * to close their own account. This route performs the deletion for the
 * AUTHENTICATED account only — the identity always comes from the verified
 * session/Bearer token, never from the request body, so it cannot be used to
 * delete someone else.
 *
 * Required confirmation: the caller must repeat their own email or handle. That
 * is checked HERE (server-side) so a stray client cannot trigger an
 * unconfirmed, irreversible deletion.
 *
 * Deleting the `auth.users` row cascades through `profiles` and therefore
 * removes the account's dogs, litters, listings, posts, conversations, saves,
 * notifications, referral codes, and entitlements along with it.
 */
export async function POST(request: Request) {
  const identity = await authenticateRequest(request);
  if (!identity) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { confirm?: string };
  const confirm = (body.confirm ?? "").trim().toLowerCase();
  if (!confirm) {
    return NextResponse.json(
      { error: "Type your email or username to confirm deletion." },
      { status: 400 },
    );
  }

  const admin = getSupabaseAdminServer();

  const [{ data: authUser }, { data: profile }] = await Promise.all([
    admin.auth.admin.getUserById(identity.userId),
    admin.from("profiles").select("email,handle,banned").eq("id", identity.userId).maybeSingle(),
  ]);

  const candidates = [
    authUser?.user?.email?.toLowerCase(),
    profile?.email?.toLowerCase(),
    profile?.handle?.toLowerCase(),
  ].filter(Boolean) as string[];

  if (!candidates.includes(confirm)) {
    return NextResponse.json(
      { error: "That doesn't match your email or username." },
      { status: 400 },
    );
  }

  // Stop future billing before the account disappears. Best-effort: a Stripe
  // outage must not trap a user inside an account they asked to close, and the
  // subscription row itself is removed by the cascade either way.
  try {
    const { data: subscription } = await admin
      .from("subscriptions")
      .select("stripe_subscription_id, status")
      .eq("user_id", identity.userId)
      .maybeSingle();

    const stripeId = subscription?.stripe_subscription_id;
    if (stripeId && (subscription?.status === "active" || subscription?.status === "trialing")) {
      const { stripe } = await import("@/lib/stripe");
      await stripe.subscriptions.cancel(stripeId);
    }
  } catch {
    // Intentionally swallowed — see above.
  }

  const { error } = await admin.auth.admin.deleteUser(identity.userId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
