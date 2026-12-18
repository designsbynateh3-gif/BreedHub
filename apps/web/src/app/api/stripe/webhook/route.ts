import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe, verifyWebhookEvent } from "@/lib/stripe";
import { getSupabaseAdminServer } from "@/lib/supabase-server";
import { createCommissionRecord } from "@/lib/commissions";
import type { Subscription } from "@breedhub/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SubscriptionRow {
  user_id: string;
  plan: "monthly" | "annual";
  status: Subscription["status"];
  price_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_end: string | null;
  canceled_at: string | null;
  cancel_at_period_end: boolean;
}

function planFromPrice(price: Stripe.Price): "monthly" | "annual" {
  return price.recurring?.interval === "year" ? "annual" : "monthly";
}

function subRow(sub: Stripe.Subscription, userId: string | null): SubscriptionRow {
  const price = sub.items.data[0]?.price;
  const trialEnd = sub.items.data[0]?.price?.recurring?.interval !== null && sub.trial_end
    ? new Date(sub.trial_end * 1000).toISOString()
    : null;
  return {
    user_id: userId ?? sub.metadata.breedhub_user_id ?? "",
    plan: price ? planFromPrice(price) : "monthly",
    status: sub.status,
    price_id: price?.id ?? null,
    current_period_start: sub.current_period_start ? new Date(sub.current_period_start * 1000).toISOString() : null,
    current_period_end: sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null,
    trial_end: trialEnd,
    canceled_at: sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
    cancel_at_period_end: sub.cancel_at_period_end,
  };
}

async function ensureEventTracked(eventId: string, userId: string | null, type: string): Promise<boolean> {
  const admin = getSupabaseAdminServer();
  const { data } = await admin
    .from("subscription_events")
    .select("id")
    .eq("stripe_event_id", eventId)
    .limit(1);
  if (data && data.length > 0) return true;
  await admin.from("subscription_events").insert({
    user_id: userId ?? undefined,
    event_type: type,
    stripe_event_id: eventId,
    payload: undefined,
  }).select("id").maybeSingle();
  return false;
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "missing signature" }, { status: 400 });

  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = await verifyWebhookEvent(payload, signature);
  } catch (e) {
    return NextResponse.json({ error: `invalid signature: ${(e as Error).message}` }, { status: 400 });
  }

  const admin = getSupabaseAdminServer();

  switch (event.type) {
    // ── Subscription activity ────────────────────────────────────────────────
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription" || !session.subscription) break;
      const userId = session.metadata?.breedhub_user_id;
      if (!userId) break;

      const sub = await stripe.subscriptions.retrieve(session.subscription as string);
      const row = subRow(sub, userId);
      await admin.from("subscriptions").upsert(
        { ...row, stripe_subscription_id: sub.id, stripe_customer_id: String(session.customer ?? ""), updated_at: new Date().toISOString() },
        { onConflict: "stripe_subscription_id" },
      );
      await ensureEventTracked(event.id, userId, event.type);
      break;
    }

    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      const userId = sub.metadata.breedhub_user_id ?? null;
      const row = subRow(sub, userId);
      await admin.from("subscriptions").upsert(
        { ...row, stripe_subscription_id: sub.id, user_id: row.user_id, updated_at: new Date().toISOString() },
        { onConflict: "stripe_subscription_id" },
      );
      await ensureEventTracked(event.id, userId, event.type);
      break;
    }

    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      await admin
        .from("subscriptions")
        .update({ status: "canceled", updated_at: new Date().toISOString(), cancel_at_period_end: false, canceled_at: new Date().toISOString() })
        .eq("stripe_subscription_id", sub.id);
      // Churn any converted referral and void its pending commissions.
      const { data: refs } = await admin
        .from("referrals")
        .select("id")
        .eq("stripe_subscription_id", sub.id);
      for (const r of refs ?? []) {
        await admin.from("referrals").update({ conversion_state: "churned" }).eq("id", r.id);
        await admin
          .from("ambassador_commissions")
          .update({ status: "voided" })
          .eq("subscription_id", sub.id)
          .eq("status", "pending");
      }
      await ensureEventTracked(event.id, null, event.type);
      break;
    }

    // ── Invoices ─────────────────────────────────────────────────────────────
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      const subId = invoice.subscription;
      if (!subId) break;
      const sub = await stripe.subscriptions.retrieve(subId as string);
      const userId = sub.metadata.breedhub_user_id ?? null;
      const row = subRow(sub, userId);
      await admin.from("subscriptions").upsert(
        { ...row, stripe_subscription_id: sub.id, updated_at: new Date().toISOString() },
        { onConflict: "stripe_subscription_id" },
      );
      if (row.user_id) {
        await admin
          .from("profiles")
          .update({ role: "breeder", updated_at: new Date().toISOString() })
          .eq("id", row.user_id);

        const alreadySeen = await ensureEventTracked(event.id, row.user_id, event.type);
        if (!alreadySeen && invoice.amount_paid) {
          // First paid invoice converts the referral and mints the commission.
          const { data: refs } = await admin
            .from("referrals")
            .select("*")
            .eq("referred_user_id", row.user_id)
            .eq("conversion_state", "registered")
            .order("created_at", { ascending: true })
            .limit(1);
          const ref = refs?.[0];
          if (ref) {
            await admin
              .from("referrals")
              .update({
                conversion_state: "converted",
                subscription_activated_at: new Date().toISOString(),
                stripe_subscription_id: String(subId),
              })
              .eq("id", ref.id);
            await admin
              .from("subscriptions")
              .update({ referral_id: ref.id, qualifies_ambassador: true })
              .eq("stripe_subscription_id", String(subId));
            const periodStart = sub.current_period_start ?? invoice.period_start ?? Date.now() / 1000;
            await createCommissionRecord({
              referralId: ref.id,
              ambassadorId: ref.ambassador_id,
              customerId: String(sub.customer),
              subscriptionId: String(subId),
              grossAmountCents: invoice.amount_paid,
              currency: (invoice.currency ?? "usd").toUpperCase(),
              accountingPeriod: new Date(periodStart * 1000).toISOString().slice(0, 7),
            });
          }
        }
      }
      break;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const subId = invoice.subscription;
      if (subId) {
        await admin
          .from("subscriptions")
          .update({ status: "past_due", updated_at: new Date().toISOString() })
          .eq("stripe_subscription_id", String(subId));
      }
      await ensureEventTracked(event.id, null, event.type);
      break;
    }

    // ── Chargebacks / refunds ────────────────────────────────────────────────
    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const subId = charge.metadata?.subscription ?? null;
      if (subId) {
        await admin
          .from("ambassador_commissions")
          .update({ status: "voided" })
          .eq("subscription_id", subId)
          .eq("status", "pending");
      }
      await ensureEventTracked(event.id, null, event.type);
      break;
    }

    case "charge.dispute.created": {
      const dispute = event.data.object as Stripe.Dispute;
      await admin
        .from("ambassador_commissions")
        .update({ status: "voided" })
        .eq("status", "pending")
        .gte("created_at", new Date(Date.now() - 1000 * 60 * 60 * 24 * 90).toISOString());
      await ensureEventTracked(event.id, null, event.type);
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}