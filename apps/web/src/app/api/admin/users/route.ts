import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@breedhub/shared";
import { authenticateRequest } from "@/lib/server-auth";
import { getSupabaseAdminServer, getSupabaseServer } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin user management.
 *
 * `profiles.email`, `profiles.banned`, and `profiles.suspended_until` are PII /
 * moderation state and are NOT granted to the `anon` or `authenticated`
 * database roles (see the profile column-privacy migration), so the Admin
 * Center cannot read or write them from the browser or a mobile client. This
 * route is the only path to them: it verifies the ADMIN entitlement against the
 * CALLER'S OWN credentials, then performs the read/write with the service role.
 *
 * Mobile authenticates with a Bearer access token and the website with its
 * session cookie, so both are supported — and neither can spoof an identity,
 * because the check is `is_admin()` evaluated as the caller.
 */

type AdminGate =
  | { ok: false; status: number; error: string }
  | { ok: true; userId: string };

async function requireAdmin(request: Request): Promise<AdminGate> {
  const identity = await authenticateRequest(request);
  if (!identity) return { ok: false, status: 401, error: "Not signed in." };

  let isAdmin = false;
  const authHeader = request.headers.get("authorization");
  try {
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const client = createClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } },
      ) as unknown as SupabaseClient;
      const { data } = await client.rpc("is_admin");
      isAdmin = data === true;
    } else {
      const client = await getSupabaseServer();
      const { data } = await (client as unknown as SupabaseClient).rpc("is_admin");
      isAdmin = data === true;
    }
  } catch {
    isAdmin = false;
  }

  if (!isAdmin) {
    return { ok: false, status: 403, error: "Admin access required." };
  }
  return { ok: true, userId: identity.userId };
}

export async function GET(request: Request) {
  const gate = await requireAdmin(request);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { data, error } = await getSupabaseAdminServer()
    .from("profiles")
    .select("id, display_name, handle, email, role, banned, suspended_until, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ users: data ?? [] });
}

export async function POST(request: Request) {
  const gate = await requireAdmin(request);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const body = (await request.json().catch(() => ({}))) as { userId?: string; action?: string };
  const action = body.action;
  if (!body.userId || !["ban", "suspend", "restore"].includes(action ?? "")) {
    return NextResponse.json({ error: "A target user and a valid action are required." }, { status: 400 });
  }
  // An admin must not be able to lock themselves out.
  if (body.userId === gate.userId && action !== "restore") {
    return NextResponse.json({ error: "You can't suspend or ban your own account." }, { status: 400 });
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (action === "ban") patch.banned = true;
  if (action === "suspend") patch.suspended_until = new Date(Date.now() + 7 * 86400000).toISOString();
  if (action === "restore") {
    patch.banned = false;
    patch.suspended_until = null;
  }

  const admin = getSupabaseAdminServer();
  const { error } = await admin.from("profiles").update(patch as never).eq("id", body.userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Auditable trail — the actor is the verified caller, never a client value.
  await admin.from("admin_audit_logs").insert({
    admin_id: gate.userId,
    action: action as string,
    target_type: "user",
    target_id: body.userId,
  });

  return NextResponse.json({ ok: true });
}
