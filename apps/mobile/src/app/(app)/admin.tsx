import * as React from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Button, Card, Chip, EmptyState, Row, Subtitle, Title, Badge, StatCard } from "@/components/ui";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import { api } from "@/lib/api";
import type { IconName } from "@/lib/icons";
import { formatMoney, timeAgo } from "@breedhub/shared";

/**
 * Admin Center — the complete administrative environment on mobile: platform
 * overview, user management (suspend/ban/restore), listing moderation, post
 * moderation, reports, referral/commission monitoring, and the audit log.
 * Every action is authorized by backend RLS against Nate's real entitlement —
 * this screen is a convenience, never the security boundary.
 */
export default function AdminCenterScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = React.useState<"overview" | "users" | "listings" | "posts" | "reports" | "commissions" | "audit">("overview");

  const tabs = [
    { id: "overview", label: "Overview", icon: "bar-chart" },
    { id: "users", label: "Users", icon: "users" },
    { id: "listings", label: "Listings", icon: "shopping-bag" },
    { id: "posts", label: "Posts", icon: "pencil" },
    { id: "reports", label: "Reports", icon: "flag" },
    { id: "commissions", label: "Commissions", icon: "receipt-text" },
    { id: "audit", label: "Audit", icon: "clipboard-list" },
  ] as const satisfies ReadonlyArray<{ id: string; label: string; icon: IconName }>;

  return (
    <View style={{ backgroundColor: theme.bg, flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + 16, backgroundColor: theme.card, borderBottomColor: theme.border }]}>
        <Title style={{ fontSize: 22 }}>Admin Center</Title>
        <Subtitle>Platform management, moderation, and configuration</Subtitle>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }} contentContainerStyle={{ gap: 8 }}>
          {tabs.map((t) => (
            <Chip key={t.id} label={t.label} icon={t.icon} active={tab === t.id} onPress={() => setTab(t.id)} />
          ))}
        </ScrollView>
      </View>

      {tab === "overview" && <OverviewTab />}
      {tab === "users" && <UsersTab />}
      {tab === "listings" && <ListingsTab />}
      {tab === "posts" && <PostsTab />}
      {tab === "reports" && <ReportsTab />}
      {tab === "commissions" && <CommissionsTab />}
      {tab === "audit" && <AuditTab />}
    </View>
  );
}

function useAdminQuery<T>(fetcher: () => Promise<T>, deps: React.DependencyList): { data: T | null; loading: boolean; refresh: () => void } {
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [key, setKey] = React.useState(0);
  React.useEffect(() => {
    let active = true;
    setLoading(true);
    fetcher().then((d) => {
      if (active) setData(d);
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key]);
  return { data, loading, refresh: () => setKey((k) => k + 1) };
}

/* ── overview ── */

function OverviewTab() {
  const insets = useSafeAreaInsets();
  const { data } = useAdminQuery(async () => {
    const [users, listings, reports, subs, breeders] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("marketplace_listings").select("id", { count: "exact", head: true }).eq("status", "published"),
      supabase.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"),
      supabase.from("subscriptions").select("status"),
      supabase.from("profiles").select("id").neq("role", "buyer"),
    ]);
    return {
      users: users.count ?? 0,
      listings: listings.count ?? 0,
      reports: reports.count ?? 0,
      activeSubs: (subs.data ?? []).filter((s) => s.status === "active").length,
      breeders: (breeders.data ?? []).length,
    };
  }, []);

  if (!data) return <Subtitle style={{ padding: 20 }}>Loading…</Subtitle>;

  return (
    <ScrollView contentContainerStyle={[styles.tab, { paddingTop: 16, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.stats}>
        <StatCard label="Users" value={data.users} icon="users" />
        <StatCard label="Live listings" value={data.listings} icon="shopping-bag" />
      </View>
      <View style={styles.stats}>
        <StatCard label="Active subs" value={data.activeSubs} icon="wallet" />
        <StatCard label="Open reports" value={data.reports} icon="flag" />
        <StatCard label="Breeders+" value={data.breeders} icon="trophy" />
      </View>
    </ScrollView>
  );
}

/* ── users ── */

type ProfileRow = {
  id: string;
  display_name: string;
  handle: string;
  email: string;
  role: string;
  banned: boolean;
  suspended_until: string | null;
  created_at: string;
};

function UsersTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // `email`, `banned`, and `suspended_until` are not granted to clients, so the
  // roster comes from the admin API — which re-verifies `is_admin()` server-side
  // and reads with the service role.
  const { data: users, loading, refresh } = useAdminQuery<ProfileRow[]>(() => api.fetchAdminUsers(), []);

  const moderate = async (u: ProfileRow, action: "ban" | "suspend" | "restore") => {
    const result = await api.moderateUser(u.id, action);
    if (!result.ok) return Alert.alert("Blocked", result.error ?? "Could not update that account.");
    refresh();
  };

  return (
    <ScrollView contentContainerStyle={[styles.tab, { paddingTop: 16, paddingBottom: insets.bottom + 24 }]}>
      {loading && <Subtitle>Loading users…</Subtitle>}
      {users?.map((u) => {
        const suspended = u.suspended_until && new Date(u.suspended_until).getTime() > Date.now();
        return (
          <Card key={u.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ color: theme.text, fontWeight: "700" }}>
                  {u.display_name} <Text style={{ color: theme.muted, fontWeight: "400" }}>@{u.handle}</Text>
                </Text>
                <Subtitle>{u.email}</Subtitle>
                <Row style={{ gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                  <Badge label={u.role} variant={u.role === "admin" ? "violet" : u.role === "ambassador" ? "gold" : u.role === "breeder" ? "green" : "default"} />
                  {u.banned && <Badge label="banned" variant="danger" />}
                  {suspended && <Badge label="suspended" variant="danger" />}
                </Row>
                <Subtitle>joined {timeAgo(u.created_at)}</Subtitle>
              </View>
            </Row>
            <Row style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
              <Button label={u.banned || suspended ? "Restore" : "Suspend 7d"} variant="ghost" onPress={() => moderate(u, u.banned || suspended ? "restore" : "suspend")} />
              <Button label={u.banned ? "Unban" : "Ban"} variant="danger" onPress={() => moderate(u, u.banned ? "restore" : "ban")} />
            </Row>
          </Card>
        );
      })}
    </ScrollView>
  );
}

/* ── listings moderation ── */

function ListingsTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: listings, loading, refresh } = useAdminQuery<Array<{ id: string; title: string; status: string; price_cents: number; currency: string; breeder: { display_name: string | null } | null }>>(
    async () => {
      const { data } = await supabase
        .from("marketplace_listings")
        .select("id,title,status,price_cents,currency,breeder:profiles!marketplace_listings_breeder_id_fkey(display_name)")
        .order("updated_at", { ascending: false })
        .limit(60);
      return (data as any[]) ?? [];
    },
    [],
  );

  const setStatus = async (id: string, status: string, title: string) => {
    const { data: me } = await supabase.auth.getUser();
    const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
    if (status === "removed") { patch.removed_at = new Date().toISOString(); patch.removed_by = me.user?.id ?? null; }
    const { error } = await supabase.from("marketplace_listings").update(patch).eq("id", id);
    if (error) return Alert.alert("Blocked", error.message);
    await supabase.from("admin_audit_logs").insert({
      admin_id: me.user!.id,
      action: `listing_${status}`,
      target_type: "listing",
      target_id: id,
    });
    void title;
    refresh();
  };

  return (
    <ScrollView contentContainerStyle={[styles.tab, { paddingTop: 16, paddingBottom: insets.bottom + 24 }]}>
      {loading && <Subtitle>Loading listings…</Subtitle>}
      {listings?.map((l) => (
        <Card key={l.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{l.title}</Text>
              <Subtitle>{l.breeder?.display_name ?? "Unknown"} · {formatMoney(l.price_cents, l.currency)}</Subtitle>
            </View>
            <Badge label={l.status} variant={l.status === "published" ? "green" : l.status === "removed" ? "danger" : "gold"} />
          </Row>
          <Row style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
            {l.status !== "published" && <Button label="Approve/Publish" variant="primary" onPress={() => setStatus(l.id, "published", l.title)} />}
            {l.status === "published" && <Button label="Unlist" variant="ghost" onPress={() => setStatus(l.id, "unavailable", l.title)} />}
            {l.status !== "removed" && <Button label="Remove" variant="danger" onPress={() => setStatus(l.id, "removed", l.title)} />}
          </Row>
        </Card>
      ))}
    </ScrollView>
  );
}

/* ── post moderation ── */

function PostsTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: posts, loading, refresh } = useAdminQuery<Array<{ id: string; text: string | null; hidden: boolean; created_at: string; author: { display_name: string | null; handle: string | null } | null }>>(
    async () => {
      const { data } = await supabase
        .from("posts")
        .select("id,text,hidden,created_at,author:profiles!posts_author_id_fkey(display_name,handle)")
        .order("created_at", { ascending: false })
        .limit(60);
      return (data as any[]) ?? [];
    },
    [],
  );

  const toggleHidden = async (p: { id: string; hidden: boolean }) => {
    const { data: me } = await supabase.auth.getUser();
    const { error } = await supabase.from("posts").update({ hidden: !p.hidden }).eq("id", p.id);
    if (error) return Alert.alert("Blocked", error.message);
    await supabase.from("moderation_actions").insert({
      admin_id: me.user!.id,
      action: p.hidden ? "content_restored" : "content_hidden",
      target_type: "post",
      target_id: p.id,
    });
    refresh();
  };

  return (
    <ScrollView contentContainerStyle={[styles.tab, { paddingTop: 16, paddingBottom: insets.bottom + 24 }]}>
      {loading && <Subtitle>Loading posts…</Subtitle>}
      {posts?.map((p) => (
        <Card key={p.id}>
          <Text style={{ color: theme.text, fontWeight: "700" }}>{p.author?.display_name ?? "Unknown"}</Text>
          <Subtitle>@{p.author?.handle ?? "…"} · {timeAgo(p.created_at)}</Subtitle>
          <Text style={{ color: theme.text, marginVertical: 6 }} numberOfLines={4}>{p.text}</Text>
          <Row style={{ justifyContent: "space-between" }}>
            <Badge label={p.hidden ? "hidden" : "visible"} variant={p.hidden ? "danger" : "green"} />
            <Button label={p.hidden ? "Restore" : "Hide"} variant={p.hidden ? "ghost" : "danger"} onPress={() => toggleHidden(p)} />
          </Row>
        </Card>
      ))}
    </ScrollView>
  );
}

/* ── reports ── */

function ReportsTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: reports, loading, refresh } = useAdminQuery<Array<{ id: string; target_type: string; target_id: string; category: string; description: string | null; status: string; created_at: string; reporter: { display_name: string | null } | null }>>(
    async () => {
      const { data } = await supabase
        .from("reports")
        .select("id,target_type,target_id,category,description,status,created_at,reporter:profiles(display_name)")
        .order("created_at", { ascending: false })
        .limit(60);
      return (data as any[]) ?? [];
    },
    [],
  );

  const resolve = async (id: string, status: "resolved" | "dismissed" | "reviewing") => {
    const { data: me } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("reports")
      .update({ status, resolved_at: status === "reviewing" ? null : new Date().toISOString() })
      .eq("id", id);
    if (error) return Alert.alert("Blocked", error.message);
    await supabase.from("admin_audit_logs").insert({
      admin_id: me.user!.id,
      action: `report_${status}`,
      target_type: "report",
      target_id: id,
    });
    refresh();
  };

  return (
    <ScrollView contentContainerStyle={[styles.tab, { paddingTop: 16, paddingBottom: insets.bottom + 24 }]}>
      {loading && <Subtitle>Loading reports…</Subtitle>}
      {reports?.length === 0 && <EmptyState icon="flag" title="No reports" hint="Member reports will appear here for review." />}
      {reports?.map((r) => (
        <Card key={r.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>
                {r.category} · {r.target_type}
              </Text>
              <Subtitle>#{r.target_id?.slice(0, 8)} · by {r.reporter?.display_name ?? "member"} · {timeAgo(r.created_at)}</Subtitle>
              {r.description ? <Text style={{ color: theme.text, marginTop: 4 }}>{r.description}</Text> : null}
            </View>
            <Badge label={r.status} variant={r.status === "open" ? "danger" : "default"} />
          </Row>
          {r.status !== "resolved" && r.status !== "dismissed" && (
            <Row style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
              <Button label="Resolve" variant="primary" onPress={() => resolve(r.id, "resolved")} />
              <Button label="Dismiss" variant="ghost" onPress={() => resolve(r.id, "dismissed")} />
            </Row>
          )}
        </Card>
      ))}
    </ScrollView>
  );
}

/* ── commissions ── */

function CommissionsTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: comms, loading } = useAdminQuery<Array<{ id: string; commission_amount_cents: number; gross_amount_cents: number; qualifying_amount_cents: number; deductions_cents: number; currency: string; accounting_period: string; status: string; created_at: string; ambassador: { display_name: string | null } | null }>>(
    async () => {
      const { data } = await supabase
        .from("ambassador_commissions")
        .select("id,commission_amount_cents,gross_amount_cents,qualifying_amount_cents,deductions_cents,currency,accounting_period,status,created_at,ambassador:profiles(display_name)")
        .order("created_at", { ascending: false })
        .limit(60);
      return (data as any[]) ?? [];
    },
    [],
  );

  return (
    <ScrollView contentContainerStyle={[styles.tab, { paddingTop: 16, paddingBottom: insets.bottom + 24 }]}>
      {loading && <Subtitle>Loading commissions…</Subtitle>}
      {comms?.length === 0 && <EmptyState icon="receipt-text" title="No commissions yet" hint="Commissions appear when referred breeders pay." />}
      {comms?.map((c) => (
        <Card key={c.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{c.ambassador?.display_name ?? "Ambassador"}</Text>
              <Subtitle>
                {c.accounting_period} · gross {formatMoney(c.gross_amount_cents, c.currency)} · qualifying {formatMoney(c.qualifying_amount_cents, c.currency)}
              </Subtitle>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ color: theme.gold, fontWeight: "800", fontSize: 16 }}>{formatMoney(c.commission_amount_cents, c.currency)}</Text>
              <Badge label={c.status} variant={c.status === "paid" ? "green" : "gold"} />
            </View>
          </Row>
        </Card>
      ))}
    </ScrollView>
  );
}

/* ── audit log ── */

function AuditTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: audits, loading } = useAdminQuery<Array<{ id: string; action: string; target_type: string | null; target_id: string | null; created_at: string; admin: { display_name: string | null } | null }>>(
    async () => {
      const { data } = await supabase
        .from("admin_audit_logs")
        .select("id,action,target_type,target_id,created_at,admin:profiles(display_name)")
        .order("created_at", { ascending: false })
        .limit(60);
      return (data as any[]) ?? [];
    },
    [],
  );

  return (
    <ScrollView contentContainerStyle={[styles.tab, { paddingTop: 16, paddingBottom: insets.bottom + 24 }]}>
      {loading && <Subtitle>Loading audit log…</Subtitle>}
      {audits?.length === 0 && <EmptyState icon="clipboard-list" title="No audit entries yet" />}
      {audits?.map((a) => (
        <Card key={a.id} style={{ paddingVertical: 10 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "600" }}>
                {a.action} {a.target_type ? `· ${a.target_type}` : ""}
                {a.target_id ? ` #${a.target_id.slice(0, 8)}` : ""}
              </Text>
              <Subtitle>{a.admin?.display_name ?? "admin"} · {timeAgo(a.created_at)}</Subtitle>
            </View>
          </Row>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { paddingHorizontal: 16, gap: 4 },
  stats: { flexDirection: "row", gap: 8, marginBottom: 8 },
});
