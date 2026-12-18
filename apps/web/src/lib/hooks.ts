"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@breedhub/shared";
import { getSupabaseBrowser, computeEntitlement, type ClientProfile } from "@breedhub/shared";

export { getSupabaseBrowser };

export type SbClient = SupabaseClient<Database>;

/**
 * Tiny data hook: run a query given a fresh client. Re-runs when deps change.
 */
export function useQuery<T>(fetcher: (client: SbClient) => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const fetcherRef = useRef(fetcher);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const client = getSupabaseBrowser();
        const result = await fetcherRef.current(client);
        if (active) setData(result);
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, refreshKey]);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  return { data, loading, error, refresh };
}

/**
 * Realtime subscription: subscribe to postgres changes on a table & callback.
 */
export function useRealtime(
  table: string,
  event: "INSERT" | "UPDATE" | "DELETE" | "*",
  callback: (payload: unknown) => void,
  userIdFilter?: { column: string; value: string },
  enabled = true,
) {
  useEffect(() => {
    if (!enabled) return;
    const client = getSupabaseBrowser();
    const filter = userIdFilter
      ? { event, schema: "public", table, filter: `${userIdFilter.column}=eq.${userIdFilter.value}` }
      : { event, schema: "public", table };
    const channel = client
      .channel("realtime-" + table + "-" + Math.random().toString(36).slice(2, 8))
      .on("postgres_changes" as never, filter as never, (payload: unknown) => callback(payload))
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [table, event, enabled, userIdFilter?.value]);
}

export function useAuthUser() {
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const client = getSupabaseBrowser();
    client.auth.getUser().then(({ data }) => {
      if (active) setUser(data.user ? { id: data.user.id, email: data.user.email } : null);
    });
    const sub = client.auth.onAuthStateChange((_e, session) => {
      if (active) setUser(session?.user ? { id: session.user.id, email: session.user.email } : null);
    });
    return () => {
      active = false;
      sub.data.subscription.unsubscribe();
    };
  }, []);
  return { user, loading };
}

export function useCurrentProfile() {
  const { user } = useAuthUser();
  return useQuery(
    async (client) => {
      if (!user) return null;
      // Explicit column list: `email`, `banned`, and `suspended_until` are not
      // granted to clients (PII / moderation state) — see the profile
      // column-privacy migration. `select("*")` would be rejected outright.
      const { data } = await client
        .from("profiles")
        .select(
          "id, created_at, updated_at, display_name, handle, avatar_url, cover_url, bio, location, role, onboarded, kennel_name, website, years_breeding, primary_breeds, interests, browsing_distance_miles, browsing_preferences, health_declarations, verification_state, notification_settings, privacy_settings",
        )
        .eq("id", user.id)
        .single();
      return (data as ClientProfile | null) ?? null;
    },
    [user?.id],
  );
}

export function useMyEntitlement() {
  const { user } = useAuthUser();
  return useQuery(
    async (client) => {
      if (!user) return null;
      const [ent, sub] = await Promise.all([
        client.from("user_entitlements").select("*").eq("user_id", user.id).maybeSingle(),
        client
          .from("subscriptions")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const { data: profile } = await client.from("profiles").select("role").eq("id", user.id).single();
      return computeEntitlement(profile as never, ent.data as never, sub.data as never);
    },
    [user?.id],
  );
}