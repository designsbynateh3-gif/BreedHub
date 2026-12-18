"use client";
import { useState } from "react";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Card, Badge, StatCard, EmptyState, Spinner, useToast, ToastBanner, KeyValue } from "@breedhub/ui";
import { Users, Banknote, PiggyBank, Link2, Gift, Megaphone, ReceiptText } from "lucide-react";
import { useAuthUser, useQuery } from "@/lib/hooks";
import ReferralProgramCard from "@/components/ReferralProgramCard";
import { formatMoney, buildReferralUrl, promoTokenFromCode, AMBASSADOR_COMMISSION_RATE } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type CommissionRow = Database["public"]["Tables"]["ambassador_commissions"]["Row"];
type PayoutRow = Database["public"]["Tables"]["ambassador_payouts"]["Row"];
type ReferralRow = Database["public"]["Tables"]["referrals"]["Row"];

export default function AmbassadorCenter() {
  const { user } = useAuthUser();
  const { toast, show } = useToast();
  const [connecting, setConnecting] = useState(false);
  const [qr, setQr] = useState<{ url: string; token: string } | null>(null);

  const { data: codes } = useQuery<Array<{ code: string; kind: string }>>(
    async (client) => (await client.from("referral_codes").select("code,kind").eq("user_id", user?.id ?? "")).data ?? [],
    [user?.id],
  );

  const { data: stats } = useQuery(
    async (client) => {
      const { data: refs } = await client.from("referrals").select("*").eq("ambassador_id", user?.id ?? "");
      const { data: comms } = await client.from("ambassador_commissions").select("*").eq("ambassador_id", user?.id ?? "");
      const { data: payouts } = await client.from("ambassador_payouts").select("*").eq("ambassador_id", user?.id ?? "");
      const rows = (refs ?? []) as ReferralRow[];
      const commissions = (comms ?? []) as CommissionRow[];
      const pending = commissions.filter((c) => c.status === "pending").reduce((a, c) => a + (c.commission_amount_cents ?? 0), 0);
      const paid = commissions.filter((c) => c.status === "paid").reduce((a, c) => a + (c.commission_amount_cents ?? 0), 0);
      const converted = rows.filter((r) => r.conversion_state === "converted").length;
      return {
        clicks: rows.reduce((a, _) => a, 0),
        registrations: rows.length,
        converted,
        pending,
        paid,
        payouts: payouts as PayoutRow[],
        commissions: commissions.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      };
    },
    [user?.id],
  );

  const connectStripe = async () => {
    setConnecting(true);
    try {
      const res = await fetch("/api/stripe/connect", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.url) window.location.href = data.url;
      else show(data.error ?? "Could not start onboarding.");
    } catch {
      show("Could not reach Stripe.");
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 2 }}>
        <h1 className="font-display" style={{ fontSize: 24, fontWeight: 800 }}>Ambassador Center</h1>
        <Badge variant="gold">60% profit share</Badge>
      </div>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>
        Share BreedHub, earn {Math.round(AMBASSADOR_COMMISSION_RATE * 100)}% of qualifying subscription profit from every breeder you bring in.
      </p>

      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", marginBottom: 20 }}>
        <StatCard label="Referrals" value={stats?.registrations ?? 0} icon={<Users size={22} />} sub={`${stats?.converted ?? 0} converted`} />
        <StatCard label="Earned (pending)" value={stats ? formatMoney(stats.pending) : "—"} icon={<Banknote size={22} />} accent={T.gold} />
        <StatCard label="Paid out" value={stats ? formatMoney(stats.paid) : "—"} icon={<PiggyBank size={22} />} accent={T.green} />
      </div>

      {/* Server-computed referral standing: qualifying count, progress toward the
          next earned free month, and the reward ledger. */}
      <ReferralProgramCard compact />

      {!codes && <Spinner />}
      {codes && codes.length === 0 && (
        <Card style={{ padding: 16, marginBottom: 16, border: `1px solid ${T.gold}55` }}>
          Your referral codes are generated automatically on your next sign-in. If none appear, contact admin.
        </Card>
      )}
      {codes && codes.length > 0 && (
        <Card style={{ padding: 18, marginBottom: 20 }}>
          <div style={{ fontWeight: 700, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><Link2 size={15} /> Your links to share</div>
          {codes.map((c) => {
            const base = c.kind === "promo" ? c.code.slice(0, c.code.indexOf("-FREE1M")) : c.code;
            const url = c.kind === "promo" ? buildReferralUrl(base, "promo") : buildReferralUrl(c.code, "standard");
            return (
              <div key={c.code} style={{ marginBottom: 12, padding: 10, borderRadius: 10, background: T.surface, border: `1px solid ${T.border}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                      {c.kind === "promo" ? <><Gift size={14} /> Promo link (free month for the breeder)</> : <><Megaphone size={14} /> Standard link</>}
                    </div>
                    <code style={{ fontSize: 12, color: T.cyan }}>{c.kind === "promo" ? promoTokenFromCode(base) : c.code}</code>
                  </div>
                  <Button size="sm" variant="cyan" onClick={() => { navigator.clipboard.writeText(url); show("Copied ✓"); }}>
                    Copy
                  </Button>
                  {c.kind === "promo" || true ? (
                    <img
                      src={`/api/qr?size=96&data=${encodeURIComponent(url)}`}
                      alt="QR code"
                      width={44}
                      height={44}
                      style={{ borderRadius: 8, border: `1px solid ${T.border}`, cursor: "pointer" }}
                      onClick={() => {
                        setQr({ url, token: c.kind === "promo" ? promoTokenFromCode(base) : c.code });
                      }}
                    />
                  ) : null}
                </div>
                <div style={{ fontSize: 11.5, color: T.muted, marginTop: 6 }}>
                  → {url}
                </div>
              </div>
            );
          })}
        </Card>
      )}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
        <Card style={{ flex: 1, minWidth: 260, padding: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>Get paid</div>
          <p style={{ color: T.muted, fontSize: 12.5, marginBottom: 12 }}>
            Connect a Stripe account to receive payouts each period. Payouts are approved by the BreedHub admin.
          </p>
          <Button variant="gold" size="sm" onClick={connectStripe} disabled={connecting}>
            {connecting ? "Redirecting…" : "Connect Stripe for payouts"}
          </Button>
        </Card>
        <Card style={{ flex: 1, minWidth: 260, padding: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>How commissions work</div>
          <div style={{ fontSize: 12.5, color: T.muted, lineHeight: 1.7 }}>
            When a breeder you refer subscribes, BreedHub earns their subscription revenue. Your commission is{" "}
            <strong style={{ color: T.gold }}>{Math.round(AMBASSADOR_COMMISSION_RATE * 100)}% of qualifying profit</strong>{" "}
            after configured deductions. Tracked transparently in your ledger below.
          </div>
        </Card>
      </div>

      {qr && (
        <Card style={{ padding: 20, marginBottom: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <div style={{ fontWeight: 700 }}>QR code — {qr.token}</div>
          <img src={`/api/qr?size=320&data=${encodeURIComponent(qr.url)}`} alt="Referral QR code" width={320} height={320} style={{ borderRadius: 12 }} />
          <div style={{ fontSize: 12, color: T.muted, wordBreak: "break-all", textAlign: "center" }}>{qr.url}</div>
          <Button size="sm" variant="ghost" onClick={() => setQr(null)}>Close</Button>
        </Card>
      )}

      <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>Commission ledger</h2>
      {stats && stats.commissions.length === 0 && (
        <EmptyState icon={<ReceiptText size={48} />} title="No commissions yet" hint="Share your link and your first commission shows up here." />
      )}
      {stats?.commissions.map((c) => (
        <Card key={c.id} style={{ padding: 14, marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              {formatMoney(c.commission_amount_cents, c.currency)}{" "}
              <span style={{ fontWeight: 400, color: T.muted }}>({c.accounting_period})</span>
            </div>
            <div style={{ color: T.muted, fontSize: 12 }}>
              Gross {formatMoney(c.gross_amount_cents, c.currency)} · deductions {formatMoney(c.deductions_cents, c.currency)}
            </div>
          </div>
          <Badge variant={c.status === "paid" ? "green" : c.status === "pending" ? "gold" : "muted"}>{c.status}</Badge>
        </Card>
      ))}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}