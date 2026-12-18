import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/server-auth";
import { stripe } from "@/lib/stripe";
import { getSupabaseAdminServer } from "@/lib/supabase-server";
import type Stripe from "stripe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();

  const { data: subs } = await getSupabaseAdminServer()
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", ctx.userId)
    .limit(1);

  const customerId = subs?.[0]?.stripe_customer_id;
  if (!customerId) {
    return NextResponse.json({ error: "No billing record found for this account." }, { status: 404 });
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/app/profile?tab=subscription`,
  });

  return NextResponse.json({ url: session.url });
}