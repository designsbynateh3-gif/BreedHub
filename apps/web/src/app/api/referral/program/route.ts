import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServer, type SupabaseServerClient } from "@/lib/supabase-server";
import { getReferralProgram } from "@/lib/referrals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The signed-in user's referral program standing.
 *
 * Used by the website, the Breeder app, and the Ambassador app so all of them
 * show the same server-computed numbers: codes, qualifying referral count,
 * progress toward the next earned free month, and the reward history. No client
 * computes or stores any of this.
 *
 * SECURITY / PARITY — this route accepts the web session cookie OR a Bearer
 * access token, exactly like `/api/auth/entitlements` and `/api/uploads/policy`.
 * It previously read only the cookie, so every mobile request returned 401 and
 * the apps silently fell back to a client query; referral links were therefore
 * never created for mobile-first accounts and never appeared in the apps.
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");

  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
      {
        global: { headers: { Authorization: token } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    ) as unknown as SupabaseServerClient;

    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    }

    const result = await getReferralProgram(client, user.id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result.program);
  }

  // Use the caller's own session client so the RPC's authorization check runs
  // against the real identity rather than the service role.
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const result = await getReferralProgram(supabase, user.id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json(result.program);
}
