import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServer, getSupabaseAdminServer } from "./supabase-server";
import type { SupabaseServerClient } from "./supabase-server";
import {
  computeEntitlement,
  type EntitlementState,
  ROLE_RANK,
  type Role,
} from "@breedhub/shared";
import type { Profile, Subscription, UserEntitlement } from "@breedhub/shared";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";

export interface AuthedContext {
  userId: string;
  email: string;
  profile: Profile;
  entitlement: EntitlementState;
  adminClient: SupabaseServerClient;
}

export class UnauthorizedError extends Error {}

export async function getAuthenticatedContext(): Promise<AuthedContext> {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    redirect("/login");
  }

  // `profiles.email`, `banned`, and `suspended_until` are not granted to client
  // roles, so the auth context reads the profile with the service-role client.
  // This runs on the server only (`server-only` import above) and the identity
  // still comes from the verified session, never from the request.
  const { data: profile } = await getSupabaseAdminServer()
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile) {
    // Profile not created yet — trigger profile creation.
    await ensureProfile(user.id, user.email ?? "user@breedhub.app");
    redirect("/onboarding");
  }

  const [{ data: entitlement }, { data: subscription }] = await Promise.all([
    supabase.from("user_entitlements").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const entitlementState = computeEntitlement(
    profile,
    entitlement as UserEntitlement | null | undefined,
    subscription as Subscription | null | undefined,
  );

  if (profile.banned) {
    throw new UnauthorizedError("This account is banned.");
  }
  if (profile.suspended_until && new Date(profile.suspended_until).getTime() > Date.now()) {
    throw new UnauthorizedError("This account is temporarily suspended.");
  }

  return {
    userId: user.id,
    email: profile.email,
    profile: profile as Profile,
    entitlement: entitlementState,
    adminClient: supabase,
  };
}

export async function requireRole(
  ctx: AuthedContext,
  required: Role,
  fallback = "/app/feed",
): Promise<AuthedContext> {
  if (ROLE_RANK[ctx.entitlement.role] < ROLE_RANK[required]) {
    redirect(fallback);
  }
  return ctx;
}

export async function requireAdmin(ctx?: AuthedContext): Promise<AuthedContext> {
  const c = ctx ?? (await getAuthenticatedContext());
  return requireRole(c, "admin", "/app/feed");
}

export async function requireBreeder(ctx?: AuthedContext): Promise<AuthedContext> {
  const c = ctx ?? (await getAuthenticatedContext());
  if (!c.entitlement.hasBreeder) {
    redirect("/app/profile?tab=subscription");
  }
  return c;
}

export async function requireAmbassador(ctx?: AuthedContext): Promise<AuthedContext> {
  const c = ctx ?? (await getAuthenticatedContext());
  if (!c.entitlement.hasAmbassador) {
    redirect("/app/feed");
  }
  return c;
}

async function ensureProfile(userId: string, email: string) {
  const supabase = getSupabaseAdminServer();
  await supabase.from("profiles").upsert(
    {
      id: userId,
      email,
      display_name: email.split("@")[0] ?? "New User",
      handle: `user${userId.slice(0, 6)}`,
      role: "buyer",
      onboarded: false,
    },
    { onConflict: "id" },
  );
}

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** The verified identity behind a request. Never trust IDs from the body. */
export interface RequestIdentity {
  userId: string;
  email: string;
}

/**
 * Resolve the caller's identity from a Bearer access token OR the web session
 * cookie. Route handlers must derive `userId`/`email` from THIS and never from
 * the request body — a body-supplied id would let anyone provision, demote, or
 * elevate an arbitrary account.
 *
 * Returns null when the request is not authenticated.
 */
export async function authenticateRequest(request: Request): Promise<RequestIdentity | null> {
  const auth = request.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    if (!token) return null;
    try {
      const client = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } },
      );
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) return null;
      return { userId: data.user.id, email: data.user.email ?? "" };
    } catch {
      return null;
    }
  }

  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    return { userId: user.id, email: user.email ?? "" };
  } catch {
    return null;
  }
}