import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/server-auth";
import { stripe } from "@/lib/stripe";
import { getSupabaseAdminServer } from "@/lib/supabase-server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

/**
 * Starts Stripe Connect onboarding for the authenticated user. Accepts either
 * the web session cookie OR a Bearer access token so the Ambassador app (and
 * any other BreedHub client) can trigger onboarding against the same account.
 * Authorization comes from the token/cookie identity — never from the client.
 */
async function authenticate(request: Request): Promise<{ userId: string } | null> {
  const auth = request.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7);
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
      { global: { headers: { Authorization: token } } },
    );
    const { data } = await client.auth.getUser();
    if (data?.user) return { userId: data.user.id };
    return null;
  }
  try {
    const ctx = await getAuthenticatedContext();
    return { userId: ctx.userId };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const auth0 = await authenticate(request);
  if (!auth0) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = auth0.userId;

  // Only the Ambassador (or an administrator) collects commission payouts.
  const admin = getSupabaseAdminServer();

  const { data: existing } = await admin
    .from("stripe_connect_accounts")
    .select("stripe_connect_account_id, status")
    .eq("user_id", userId)
    .limit(1);

  let connectAccountId = existing?.[0]?.stripe_connect_account_id ?? null;

  if (!connectAccountId) {
    const account = await stripe.accounts.create({
      type: "express",
      metadata: { breedhub_user_id: userId },
    });
    connectAccountId = account.id;
    await admin.from("stripe_connect_accounts").upsert(
      {
        user_id: userId,
        stripe_connect_account_id: account.id,
        status: "onboarding",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  }

  const link = await stripe.accountLinks.create({
    account: connectAccountId,
    refresh_url: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/app/ambassador-center?tab=payouts`,
    return_url: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/app/ambassador-center?tab=payouts&connected=1`,
    type: "account_onboarding",
  });

  return NextResponse.json({ url: link.url });
}