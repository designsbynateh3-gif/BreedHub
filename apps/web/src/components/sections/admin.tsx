"use client";
import { useState } from "react";
import type { ReactNode } from "react";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Card, Badge, Tabs, StatCard, Spinner, EmptyState, useToast, ToastBanner, KeyValue } from "@breedhub/ui";
import { BarChart, Users as UsersIcon, Flag, ReceiptText, ClipboardList, Settings, ShoppingBag, CreditCard, Trophy } from "lucide-react";
import { useQuery } from "@/lib/hooks";
import { timeAgo } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type ReportRow = Database["public"]["Tables"]["reports"]["Row"];
type AuditRow = Database["public"]["Tables"]["admin_audit_logs"]["Row"];
type SubRow = Database["public"]["Tables"]["subscriptions"]["Row"];

function TabLabel({ children }: { children: ReactNode }) {
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{children}</span>;
}

export default function AdminCenter() {
  const [tab, setTab] = useState("overview");
  return (
    <div>
      <h1 className="font-display" style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Admin Center</h1>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>Platform management, moderation, and configuration.</p>
      <Tabs
        items={[
          { id: "overview", label: <TabLabel><BarChart size={14} /> Overview</TabLabel> },
          { id: "users", label: <TabLabel><UsersIcon size={14} /> Users</TabLabel> },
          { id: "reports", label: <TabLabel><Flag size={14} /> Reports</TabLabel> },
          { id: "commissions", label: <TabLabel><ReceiptText size={14} /> Commissions</TabLabel> },
          { id: "audits", label: <TabLabel><ClipboardList size={14} /> Audit log</TabLabel> },
          { id: "settings", label: <TabLabel><Settings size={14} /> Platform settings</TabLabel> },
        ]}
        active={tab}
        onChange={setTab}
        style={{ marginBottom: 16 }}
      />
      {tab === "overview" && <Overview />}
      {tab === "users" && <Users />}
      {tab === "reports" && <Reports />}
      {tab === "commissions" && <Commissions />}
      {tab === "audits" && <Audits />}
      {tab === "settings" && <PlatformSettings />}
    </div>
  );
}

function Overview() {
  const { data } = useQuery(async (client) => {
    const users = await client.from("profiles").select("id", { count: "exact", head: true });
    const listings = await client.from("marketplace_listings").select("*", { count: "exact", head: true }).eq("status", "published");
    const reports = await client.from("reports").select("*", { count: "exact", head: true }).eq("status", "open");
    const subs = await client.from("subscriptions").select("*").eq("status", "active");
    const breeders = await client.from("profiles").select("id").neq("role", "buyer");
    return {
      users: users.count ?? 0,
      listings: listings.count ?? 0,
      reports: reports.count ?? 0,
      activeSubs: (subs.data ?? []).length as number,
      breeders: (breeders.data ?? []).length as number,
    };
  }, []);
  if (!data) return <Spinner />;
  return (
    <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>
      <StatCard label="Users" value={data.users} icon={<UsersIcon size={22} />} />
      <StatCard label="Published listings" value={data.listings} icon={<ShoppingBag size={22} />} />
      <StatCard label="Active subscriptions" value={data.activeSubs} icon={<CreditCard size={22} />} accent={T.gold} />
      <StatCard label="Breeders+" value={data.breeders} icon={<Trophy size={22} />} accent={T.violet} />
      <StatCard label="Open reports" value={data.reports} icon={<Flag size={22} />} accent={data.reports ? T.rose : T.green} />
    </div>
  );
}

/** A user row as returned by the admin API (includes the non-public
 *  `email` / `banned` / `suspended_until` columns). */
type AdminUser = {
  id: string;
  display_name: string;
  handle: string;
  email: string;
  role: string;
  banned: boolean;
  suspended_until: string | null;
  created_at: string;
};

function Users() {
  const { toast, show } = useToast();
  // `email`, `banned`, and `suspended_until` are not granted to clients, so the
  // roster comes from the admin API, which re-verifies `is_admin()` server-side.
  const { data: users, loading, refresh } = useQuery<AdminUser[]>(async () => {
    const res = await fetch("/api/admin/users");
    if (!res.ok) return [];
    const json = (await res.json().catch(() => ({}))) as { users?: AdminUser[] };
    return json.users ?? [];
  }, []);

  const moderate = async (id: string, action: "ban" | "suspend" | "restore") => {
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, action }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return show(json.error ?? "Could not update that account.");
    show(action === "restore" ? "Account restored ✓" : action === "ban" ? "Account banned ✓" : "Account suspended for 7 days ✓");
    refresh();
  };

  return (
    <div>
      {loading && <Spinner />}
      {users?.map((u) => (
        <Card key={u.id} style={{ padding: "12px 14px", marginBottom: 8, display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              {u.display_name} <Badge variant={u.role === "admin" ? "violet" : u.role === "ambassador" ? "gold" : u.role === "breeder" ? "green" : "muted"}>{u.role}</Badge>
              {u.banned && <Badge variant="rose">banned</Badge>}
              {u.suspended_until && new Date(u.suspended_until).getTime() > Date.now() && <Badge variant="rose">suspended</Badge>}
            </div>
            <div style={{ color: T.muted, fontSize: 12 }}>{u.email} · @{u.handle} · joined {timeAgo(u.created_at)}</div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <Button size="sm" variant="ghost" onClick={() => moderate(u.id, u.suspended_until && new Date(u.suspended_until).getTime() > Date.now() || u.banned ? "restore" : "suspend")}>
              {u.banned || (u.suspended_until && new Date(u.suspended_until).getTime() > Date.now()) ? "Restore" : "Suspend 7d"}
            </Button>
            <Button size="sm" variant={u.banned ? "ghost" : "danger"} onClick={() => moderate(u.id, u.banned ? "restore" : "ban")}>
              {u.banned ? "Unban" : "Ban"}
            </Button>
          </div>
        </Card>
      ))}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}

function Reports() {
  const { toast, show } = useToast();
  const { data: reports, loading, refresh } = useQuery<Array<ReportRow & { reporter: { display_name: string } | null }>>(
    async (client) =>
      ((await client.from("reports").select("*, reporter:profiles(display_name)").order("created_at", { ascending: false }).limit(50)).data as unknown as Array<ReportRow & { reporter: { display_name: string } | null }>) ?? [],
    [],
  );

  const resolve = async (id: string, status: "resolved" | "dismissed") => {
    const client = getSupabaseBrowser();
    await client
      .from("reports")
      .update({ status, resolved_at: new Date().toISOString() })
      .eq("id", id);
    show(`Report ${status} ✓`);
    refresh();
  };

  return (
    <div>
      {loading && <Spinner />}
      {!loading && (!reports || reports.length === 0) && <EmptyState icon={<Flag size={48} />} title="No reports" hint="Reports from members appear here for review." />}
      {reports?.map((r) => (
        <Card key={r.id} style={{ padding: "12px 14px", marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {r.category} <Badge variant={r.status === "open" ? "rose" : "muted"}>{r.status}</Badge>
                <span style={{ color: T.muted, fontWeight: 400 }}> · {r.target_type} #{r.target_id?.slice(0, 8)}</span>
              </div>
              <div style={{ color: T.muted, fontSize: 12 }}>
                Reported by {r.reporter?.display_name ?? "member"} · {timeAgo(r.created_at)}
              </div>
              {r.description && <div style={{ fontSize: 13, marginTop: 6 }}>{r.description}</div>}
            </div>
            {r.status === "open" && (
              <div style={{ display: "flex", gap: 6 }}>
                <Button size="sm" variant="green" onClick={() => resolve(r.id, "resolved")}>Resolve</Button>
                <Button size="sm" variant="ghost" onClick={() => resolve(r.id, "dismissed")}>Dismiss</Button>
              </div>
            )}
          </div>
        </Card>
      ))}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}

function Commissions() {
  const { data: commissions } = useQuery<Array<Database["public"]["Tables"]["ambassador_commissions"]["Row"] & { ambassador: { display_name: string } | null }>>(
    async (client) =>
      ((await client.from("ambassador_commissions").select("*, ambassador:profiles(display_name)").order("created_at", { ascending: false }).limit(50)).data as unknown as Array<Database["public"]["Tables"]["ambassador_commissions"]["Row"] & { ambassador: { display_name: string } | null }>) ?? [],
    [],
  );
  return (
    <div>
      {!commissions || commissions.length === 0 ? (
        <EmptyState icon={<ReceiptText size={48} />} title="No commissions yet" hint="Commissions appear when referred breeders pay." />
      ) : (
        commissions.map((c) => (
          <Card key={c.id} style={{ padding: "12px 14px", marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{c.ambassador?.display_name ?? "Ambassador"}</div>
              <div style={{ color: T.muted, fontSize: 12 }}>
                {c.accounting_period} · gross {c.gross_amount_cents / 100} · qual {c.qualifying_amount_cents / 100}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="font-display" style={{ fontWeight: 800, color: T.gold }}>${(c.commission_amount_cents / 100).toFixed(2)}</div>
              <Badge variant={c.status === "paid" ? "green" : "gold"}>{c.status}</Badge>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}

function Audits() {
  const { data: audits } = useQuery<AuditRow[]>(
    async (client) => (await client.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(50)).data ?? [],
    [],
  );
  return (
    <div>
      {!audits || audits.length === 0 ? <EmptyState icon={<ClipboardList size={48} />} title="No audit entries yet" /> :
        audits.map((a) => (
          <Card key={a.id} style={{ padding: "10px 14px", marginBottom: 6, fontSize: 13, display: "flex", justifyContent: "space-between" }}>
            <span><strong>{a.action}</strong> on {a.target_type ?? "—"}{a.target_id ? ` #${a.target_id.slice(0, 8)}` : ""}</span>
            <span style={{ color: T.muted, fontSize: 12 }}>{timeAgo(a.created_at)}</span>
          </Card>
        ))}
    </div>
  );
}

function PlatformSettings() {
  const { toast, show } = useToast();
  const { data, refresh } = useQuery(async (client) => {
    const { data } = await client.from("platform_settings").select("key,value");
    return (data ?? []) as Array<{ key: string; value: Record<string, unknown> }>;
  }, []);

  const saveConfig = async (newPercent: number) => {
    const client = getSupabaseBrowser();
    const { error } = await client
      .from("platform_settings")
      .update({ value: { deduction_percent: newPercent }, updated_at: new Date().toISOString() })
      .eq("key", "commission_config");
    if (error) return show(error.message);
    show("Commission config saved ✓");
    refresh();
  };

  return (
    <div style={{ maxWidth: 520 }}>
      {!data && <Spinner />}
      {data?.map((s) => (
        <Card key={s.key} style={{ padding: 16, marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{s.key}</div>
          <div style={{ color: T.muted, fontSize: 12, wordBreak: "break-all", marginBottom: 10 }}>{JSON.stringify(s.value)}</div>
          {s.key === "commission_config" && (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <KeyValue label="Deduction on commission revenue" value={(s.value.deduction_percent as number * 100).toFixed(0) + "%"} />
              <Button size="sm" variant="cyan" onClick={() => {
                const p = prompt("Deduction percent (e.g. 2 = 2%):", String((s.value.deduction_percent as number) * 100));
                if (p) saveConfig(Math.max(0, parseFloat(p) / 100));
              }}>Edit</Button>
            </div>
          )}
        </Card>
      ))}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}