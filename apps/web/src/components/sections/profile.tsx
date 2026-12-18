"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Card, Button, Avatar, Badge, Tabs, Input, Field, KeyValue, Spinner, useToast, ToastBanner } from "@breedhub/ui";
import { useAuthUser, useCurrentProfile, useMyEntitlement, useQuery } from "@/lib/hooks";
import { ROLE_LABELS, formatMoney, buildReferralUrl, promoTokenFromCode } from "@breedhub/shared";
import { Home, Link2 } from "lucide-react";
import type { Database } from "@breedhub/shared";

type SubRow = Database["public"]["Tables"]["subscriptions"]["Row"];

export default function ProfileSection() {
  const { user } = useAuthUser();
  const params = useSearchParams();
  const tab = params.get("tab") === "subscription" ? "subscription" : "overview";
  const { data: profile, refresh } = useCurrentProfile();
  const { data: ent } = useMyEntitlement();
  const { toast, show } = useToast();
  const [saving, setSaving] = useState(false);

  const { data: subscription } = useQuery<SubRow | null>(
    async (client) =>
      (
        await client
          .from("subscriptions")
          .select("*")
          .eq("user_id", user?.id ?? "")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      ).data ?? null,
    [user?.id],
  );

  const { data: referralCodes } = useQuery<Array<{ code: string; kind: string }>>(
    async (client) =>
      (await client.from("referral_codes").select("code,kind").eq("user_id", user?.id ?? "")).data ?? [],
    [user?.id],
  );

  const save = async () => {
    setSaving(true);
    const client = getSupabaseBrowser();
    await client
      .from("profiles")
      .update({
        display_name: profile?.display_name,
        kennel_name: profile?.kennel_name,
        location: profile?.location,
        website: profile?.website,
        avatar_url: profile?.avatar_url,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user!.id);
    setSaving(false);
    refresh();
    show("Profile saved ✓");
  };

  const startUpgrade = async () => {
    const res = await fetch("/api/stripe/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ interval: "month" }),
    });
    const data = await res.json();
    if (res.ok && data.url) {
      window.location.href = data.url;
    } else {
      show(data.error ?? "Could not start checkout.");
    }
  };

  const openPortal = async () => {
    const res = await fetch("/api/stripe/portal", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.url) window.location.href = data.url;
    else show(data.error ?? "Could not open billing.");
  };

  const tabs = [
    { id: "overview", label: "Profile" },
    ...((profile?.role === "breeder" || ent?.hasBreeder) ? [{ id: "subscription", label: "Subscription" }] : []),
  ];

  return (
    <Card style={{ padding: 0, overflow: "hidden", maxWidth: 640 }}>
      <div
        style={{
          height: 120,
          background: `linear-gradient(120deg, ${T.violet}33, ${T.cyan}33)`,
          display: "flex",
          alignItems: "flex-end",
          padding: "0 24px 0 24px",
        }}
      >
        <div style={{ transform: "translateY(28px)" }}>
          <Avatar name={profile?.display_name ?? "?"} url={profile?.avatar_url} size={72} />
        </div>
      </div>
      <div style={{ padding: "44px 24px 24px" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <h1 className="font-display" style={{ fontSize: 24, fontWeight: 800 }}>{profile?.display_name ?? "Loading…"}</h1>
          {ent && <Badge variant={ent.hasAdmin ? "violet" : ent.hasAmbassador ? "gold" : ent.hasBreeder ? "green" : "muted"}>{ROLE_LABELS[ent.role]}</Badge>}
          {profile?.verification_state === "verified" && <Badge variant="cyan">✓ Verified</Badge>}
        </div>
        <div style={{ color: T.muted, fontSize: 13 }}>@{profile?.handle}</div>
        {profile?.kennel_name && (
          <div style={{ fontSize: 13, marginTop: 4, display: "flex", alignItems: "center", gap: 5 }}><Home size={13} /> {profile.kennel_name}{profile.website ? ` · ${profile.website}` : ""}</div>
        )}

        <Tabs items={tabs} active={tab} onChange={() => {}} style={{ margin: "16px 0" }} />

        {tab === "overview" && (
          <div style={{ display: "grid", gap: 12 }}>
            <Field label="Display name">
              <Input defaultValue={profile?.display_name ?? ""} onChange={(e) => profile && (profile.display_name = e.target.value)} />
            </Field>
            {(ent?.hasBreeder || profile?.role === "breeder") && (
              <>
                <Field label="Kennel name">
                  <Input defaultValue={profile?.kennel_name ?? ""} onChange={(e) => profile && (profile.kennel_name = e.target.value)} />
                </Field>
                <Field label="Website">
                  <Input defaultValue={profile?.website ?? ""} onChange={(e) => profile && (profile.website = e.target.value)} />
                </Field>
              </>
            )}
            <Field label="Bio">
              <Input defaultValue={profile?.bio ?? ""} onChange={(e) => profile && (profile.bio = e.target.value)} />
            </Field>
            <Button variant="cyan" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save profile"}</Button>

            {(ent?.hasAmbassador || ent?.hasBreeder) && referralCodes && referralCodes.length > 0 && (
              <div style={{ marginTop: 8, padding: 14, borderRadius: 12, background: T.surface, border: `1px solid ${T.border}` }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}><Link2 size={14} /> Your referral links</div>
                {referralCodes.map((c) => {
                  const kind = c.kind;
                  const url = kind === "promo"
                    ? buildReferralUrl(c.code.slice(0, c.code.indexOf("-FREE1M")), "promo")
                    : buildReferralUrl(c.code, "standard");
                  const token = kind === "promo" ? promoTokenFromCode(c.code.slice(0, c.code.indexOf("-FREE1M"))) : c.code;
                  return (
                    <div key={c.code} style={{ fontSize: 12.5, marginBottom: 6 }}>
                      <div style={{ color: T.muted }}>{kind === "promo" ? "Promo (free month)" : "Standard"}</div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <code style={{ background: T.void, padding: "4px 8px", borderRadius: 6, fontSize: 12 }}>{token}</code>
                        <button className="react-btn" onClick={() => { navigator.clipboard.writeText(url); show("Copied ✓"); }}>Copy</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "subscription" && (
          <div>
            <KeyValue label="Plan" value={subscription?.plan === "annual" ? "Annual (Breeder)" : (subscription?.status === "trialing" ? "Breeder — Trial" : ent?.promoActive ? "Breeder — Promo" : "Buyer (free)")} />
            <KeyValue label="Status" value={subscription ? <Badge variant={subscription.status === "active" || subscription.status === "trialing" ? "green" : "muted"}>{subscription.status}</Badge> : "—"} />
            <KeyValue label="Next charge" value={subscription?.current_period_end ? new Date(subscription.current_period_end).toLocaleDateString() : "—"} />
            <KeyValue label="Amount" value={subscription?.price_id ? "See Stripe" : (ent?.promoActive ? "Free (promotional month)" : "$29/mo or $249/yr")} />

            {ent?.hasBreeder ? (
              <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                <Button variant="cyan" onClick={openPortal}>Manage billing</Button>
              </div>
            ) : (
              <div style={{ marginTop: 16, padding: 16, borderRadius: 12, background: "rgba(245,200,66,0.08)", border: `1px solid ${T.gold}44` }}>
                <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Go from Dog Lover to Breeder</div>
                <p style={{ color: T.muted, fontSize: 13, marginBottom: 12 }}>
                  Unlimited listings, 3D FlickScan uploads, verified badge, analytics, and more for just {formatMoney(2900)}/mo.
                </p>
                <Button variant="gold" onClick={startUpgrade}>Become a breeder</Button>
              </div>
            )}
          </div>
        )}
      </div>
      {toast && <ToastBanner message={toast} />}
    </Card>
  );
}