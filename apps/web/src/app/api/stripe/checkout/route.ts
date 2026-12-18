import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/server-auth";
import { stripe, resolveBreederPrice } from "@/lib/stripe";
import { attributeReferral } from "@/lib/referrals";
import { getSupabaseAdminServer } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  const body = (await request.json().catch(() => ({}))) as { interval?: string };
  const interval = body.interval === "year" ? "year" : "month";

  const price = await resolveBreederPrice(interval);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const admin = getSupabaseAdminServer();

  // Re-attribute a signup referral token if one was recorded on the profile.
  await attributeReferral(ctx.userId, ctx.email, null);

  const { data: subs } = await admin
    .from("subscriptions")
    .select("stripe_customer_id, status")
    .eq("user_id", ctx.userId)
    .limit(1);

  let customerId: string | null = subs?.[0]?.stripe_customer_id ?? null;
  if (!customerId) {
    const customers = await stripe.customers.list({ email: ctx.email, limit: 1 });
    customerId = customers.data[0]?.id ?? null;
  }
  if (!customerId) {
    const created = await stripe.customers.create({
      email: ctx.email,
      metadata: { breedhub_user_id: ctx.userId },
    });
    customerId = created.id;
    await admin.from("subscriptions").upsert(
      { user_id: ctx.userId, stripe_customer_id: created.id },
      { onConflict: "user_id" },
    );
  }

  const hasActiveSub = (subs ?? []).some((s) => s.status !== "canceled" && s.status !== "incomplete_expired");

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: price.id, quantity: 1 }],
    ...(ctx.entitlement.promoActive && !hasActiveSub
      ? { subscription_data: { trial_period_days: 30 } }
      : {}),
    success_url: `${appUrl}/app/breeder-center?welcome=1`,
    cancel_url: `${appUrl}/onboarding?type=breeder`,
    metadata: {
      breedhub_user_id: ctx.userId,
    },
  });

  return NextResponse.json({ url: session.url });
}