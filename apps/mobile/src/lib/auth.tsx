import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { api } from "./api";
import { computeEntitlement, type EntitlementState, type Role } from "@breedhub/shared";
import {
  clearStoredReferralToken,
  getStoredReferralToken,
  isAccountProvisioned,
  markAccountProvisioned,
} from "./referral-link";

export type { Role };

export interface Profile {
  id: string;
  email?: string;
  display_name?: string;
  handle?: string;
  avatar_url?: string | null;
  role?: string;
  onboarded?: boolean;
  banned?: boolean;
  kennel_name?: string | null;
  bio?: string | null;
  location?: string | null;
  interests?: string[] | null;
  browsing_distance_miles?: number | null;
  notification_settings?: Record<string, unknown>;
  privacy_settings?: Record<string, unknown>;
}

interface AuthState {
  ready: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  /** True once the profile + entitlements for the current session are resolved. */
  profileReady: boolean;
  role: Role;
  hasBreeder: boolean;
  hasAmbassador: boolean;
  isAdmin: boolean;
  subscriptionActive: boolean;
  promoActive: boolean;
  promoExpiresAt: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
}

const AuthContext = React.createContext<AuthState | null>(null);

const NO_ENTITLEMENT = computeEntitlement(null, null, null);

/**
 * Resolve role + entitlements the same way EVERY BreedHub interface does — via
 * the shared `computeEntitlement`. This is deliberately not re-implemented
 * here: the database's `has_breeder_access()` grants Breeder access to
 * permanent grants, ACTIVE SUBSCRIPTIONS, and promotional free months, and the
 * website uses this same function. Deriving the mobile role from
 * `user_entitlements` alone (as this file previously did) meant a Breeder who
 * paid through Stripe, or who redeemed a promo free month, was shown as a
 * plain Buyer in every mobile build while the website and RLS treated them as
 * a Breeder.
 */
async function loadProfileAndEntitlement(
  userId: string,
): Promise<{ profile: Profile; entitlement: EntitlementState }> {
  const [{ data: profile }, { data: ent }, { data: subscription }] = await Promise.all([
    // Explicit column list: `email`, `banned`, and `suspended_until` are not
    // granted to clients (PII / moderation state), so `select("*")` is
    // rejected. Admin reads of those columns go through the shared web API.
    supabase
      .from("profiles")
      .select(
        "id, display_name, handle, avatar_url, cover_url, bio, role, onboarded, kennel_name, website, years_breeding, primary_breeds, interests, browsing_distance_miles, notification_settings, privacy_settings, verification_state, created_at, updated_at",
      )
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("user_entitlements").select("*").eq("user_id", userId).maybeSingle(),
    supabase
      .from("subscriptions")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const p = (profile as Profile) ?? { id: userId };
  const entitlement = computeEntitlement(p as never, ent as never, subscription as never);
  return { profile: p, entitlement };
}

async function ensureProfile(user: User) {
  const { data } = await supabase.from("profiles").select("id").eq("id", user.id).maybeSingle();
  if (data) return;
  const email = user.email ?? `user@breedhub.app`;
  const name = (user.user_metadata?.display_name as string) ?? email.split("@")[0];
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 20);
  // `handle` is UNIQUE. Silently ignoring the error left a brand-new account
  // with no profile at all when the slug was already taken, so retry with an
  // id-derived handle and only give up if the profile genuinely cannot exist.
  for (const handle of [slug || `user${user.id.slice(0, 6)}`, `user${user.id.slice(0, 6)}`]) {
    const { error } = await supabase
      .from("profiles")
      .insert({ id: user.id, email, display_name: name, handle, role: "buyer", onboarded: false });
    if (!error) return;
    if (error.code !== "23505") return;
    const { data: now } = await supabase.from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (now) return;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(false);
  const [profileReady, setProfileReady] = React.useState(false);
  const [session, setSession] = React.useState<Session | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [entitlement, setEntitlement] = React.useState<EntitlementState>(NO_ENTITLEMENT);

  const refresh = React.useCallback(async (user: User) => {
    setProfileReady(false);
    await ensureProfile(user).catch(() => undefined);

    // One-time, idempotent backend provisioning: creates the account's referral
    // codes and attributes any referral link this device captured. Running it
    // here (rather than only in the signup screen) is what makes mobile-first
    // signups attributable even when email confirmation means the account exists
    // before a session does — the token stays stored until it is applied.
    if (!(await isAccountProvisioned(user.id))) {
      const referral = await getStoredReferralToken();
      const result = await api.provisionAccount(undefined, referral).catch(() => ({ ok: false as const }));
      if (result.ok) {
        await markAccountProvisioned(user.id);
        if (referral) await clearStoredReferralToken();
      }
    }

    const res = await loadProfileAndEntitlement(user.id).catch(() => null);
    if (res) {
      setProfile(res.profile);
      setEntitlement(res.entitlement);
    }
    setProfileReady(true);
  }, []);

  React.useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session?.user) await refresh(data.session.user);
      else setProfileReady(true);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (s?.user) void refresh(s.user);
      else {
        setProfile(null);
        setEntitlement(NO_ENTITLEMENT);
        setProfileReady(true);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const reload = React.useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) await refresh(data.session.user);
  }, [refresh]);

  const signIn = React.useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUp = React.useCallback(async (name: string, email: string, password: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name } },
    });
    if (error) throw error;
  }, []);

  const signOut = React.useCallback(async () => {
    setProfile(null);
    setEntitlement(NO_ENTITLEMENT);
    await supabase.auth.signOut();
  }, []);

  const state: AuthState = {
    ready,
    profileReady,
    session,
    user: session?.user ?? null,
    profile,
    role: entitlement.role,
    hasBreeder: entitlement.hasBreeder,
    hasAmbassador: entitlement.hasAmbassador,
    isAdmin: entitlement.hasAdmin,
    subscriptionActive: entitlement.subscriptionActive,
    promoActive: entitlement.promoActive,
    promoExpiresAt: entitlement.promoExpiresAt,
    signIn,
    signUp,
    signOut,
    reload,
  };

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
