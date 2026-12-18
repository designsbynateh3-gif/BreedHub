import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

let browserClient: SupabaseClient<Database> | null = null;

/**
 * Browser-safe Supabase client with anon (publishable) key.
 * Safe to use in any client component or app entry.
 */
export function getSupabaseBrowser(): SupabaseClient<Database> {
  if (browserClient) return browserClient;

  const url = getEnv("NEXT_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_URL", "SUPABASE_URL");
  const anonKey =
    getEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "EXPO_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY");

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase URL/anon key. Set NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (or EXPO_PUBLIC_* on mobile).",
    );
  }

  browserClient = createClient<Database>(url, anonKey, {
    auth: {
      persistSession: typeof window !== "undefined",
      autoRefreshToken: true,
      detectSessionInUrl: typeof window !== "undefined",
    },
  });
  return browserClient;
}

function getEnv(...names: string[]): string {
  for (const n of names) {
    const v = (typeof process !== "undefined" && process.env ? process.env[n] : undefined) as
      | string
      | undefined;
    if (v) return v;
  }
  return "";
}

/**
 * Server-side Supabase client scoped to the user's session cookie (anon key).
 * For browser-less environments or server components.
 */
export function getSupabaseServer(): SupabaseClient<Database> {
  const url = getEnv("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL");
  const anonKey = getEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY");
  if (!url || !anonKey) throw new Error("Missing Supabase server env.");
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Service-role client. SERVER ONLY — never import into client components
 * or mobile apps (not shipped there, and guarded by env check).
 */
export function getSupabaseService(): SupabaseClient<Database> {
  const url = getEnv("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY required in server environment only.");
  }
  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getSupabaseAdmin(): SupabaseClient<Database> {
  return getSupabaseService();
}