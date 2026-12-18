"use client";
import { useEffect, useState } from "react";
import { T, Card, Badge, Button, Spinner, useToast, ToastBanner } from "@breedhub/ui";
import { Users, Gift, Megaphone, Link2, Trophy, Clock } from "lucide-react";
import {
  buildReferralUrl,
  promoTokenFromCode,
  REFERRAL_PROMO_SUFFIX,
  type ReferralProgram,
} from "@breedhub/shared";

/**
 * The Breeder referral program.
 *
 * Every number here comes from the server (`/api/referral/program` →
 * `referral_program` RPC). The client cannot increment a counter, mint a free
 * month, or alter a reward — rewards are granted by a database trigger when a
 * referred user's subscription genuinely activates.
 */
export default function ReferralProgramCard({ compact = false }: { compact?: boolean }) {
  const [program, setProgram] = useState<ReferralProgram | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast, show } = useToast();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/referral/program");
        const data = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok) {
          setError((data as { error?: string } | null)?.error ?? "Could not load your referral program.");
        } else {
          setProgram(data as ReferralProgram);
        }
      } catch {
        if (active) setError("Could not load your referral program.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Card style={{ padding: 18 }}><Spinner /></Card>;
  if (error) {
    return (
      <Card style={{ padding: 18 }}>
        <div style={{ fontWeight: 700, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
          <Users size={15} /> Referral program
        </div>
        <div style={{ color: T.muted, fontSize: 12.5 }}>{error}</div>
      </Card>
    );
  }
  if (!program) return null;

  const threshold = program.threshold || 15;
  const qualifying = program.qualifying_referrals;
  const inProgress = qualifying % threshold;
  const pct = Math.min(100, Math.round((inProgress / threshold) * 100));
  const promoActive = !!program.promotional_until && new Date(program.promotional_until).getTime() > Date.now();

  const standard = program.codes.find((c) => c.kind === "standard");
  const promo = program.codes.find((c) => c.kind === "promo");

  const copy = (url: string) => {
    void navigator.clipboard.writeText(url).then(
      () => show("Copied ✓"),
      () => show("Copy failed — select the link manually."),
    );
  };

  return (
    <Card style={{ padding: 18, marginBottom: compact ? 12 : 20 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
          <Users size={15} /> Referral program
        </div>
        <Badge variant={program.free_months_earned > 0 ? "gold" : "muted"}>
          {program.free_months_earned} free month{program.free_months_earned === 1 ? "" : "s"} earned
        </Badge>
      </div>

      <p style={{ color: T.muted, fontSize: 12.5, margin: "8px 0 14px", lineHeight: 1.6 }}>
        Refer a breeder. You earn <strong style={{ color: T.gold }}>one free month</strong> of BreedHub
        Breeder access for every {threshold} referrals that turn into an active subscription.
      </p>

      {/* Progress toward the next earned month */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
          <span>
            <strong style={{ fontSize: 15 }}>{qualifying}</strong>{" "}
            <span style={{ color: T.muted }}>qualifying referrals</span>
          </span>
          <span style={{ color: T.muted }}>
            {program.remaining_to_next_reward === 0
              ? "Reward earned 🎉"
              : `${program.remaining_to_next_reward} to your next free month`}
          </span>
        </div>
        <div style={{ height: 8, borderRadius: 999, background: T.surface, border: `1px solid ${T.border}`, overflow: "hidden" }}>
          <div
            style={{
              width: `${pct}%`,
              height: "100%",
              background: `linear-gradient(90deg, ${T.cyan}, ${T.gold})`,
              transition: "width 300ms ease",
            }}
          />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: T.muted, marginTop: 5 }}>
          <span>{inProgress} of {threshold} in this cycle</span>
          <span>
            {program.total_referrals} total · {program.converted_referrals} converted
          </span>
        </div>
      </div>

      {promoActive && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "9px 12px",
            borderRadius: 10,
            background: `${T.gold}18`,
            border: `1px solid ${T.gold}55`,
            fontSize: 12.5,
            marginBottom: 14,
          }}
        >
          <Trophy size={15} color={T.gold} />
          <span>
            Breeder access active through{" "}
            <strong>{new Date(program.promotional_until as string).toLocaleDateString()}</strong>
          </span>
        </div>
      )}

      {/* Both links, clearly separated */}
      {!compact && (
        <div style={{ display: "grid", gap: 10, marginBottom: program.rewards.length ? 14 : 0 }}>
          {standard && (
            <LinkRow
              icon={<Megaphone size={14} />}
              title="Standard referral link"
              note="Tracks everyone you refer and their future subscription activity."
              token={standard.code}
              url={buildReferralUrl(standard.code, "standard")}
              onCopy={copy}
            />
          )}
          {promo && (
            <LinkRow
              icon={<Gift size={14} />}
              title="Promotional link — gives a free month"
              note="The person you refer gets their first month of Breeder access free."
              token={promoTokenFromCode(promo.code.replace(new RegExp(`${REFERRAL_PROMO_SUFFIX}$`), ""))}
              url={buildReferralUrl(promo.code.replace(new RegExp(`${REFERRAL_PROMO_SUFFIX}$`), ""), "promo")}
              onCopy={copy}
            />
          )}
          {!standard && !promo && (
            <div style={{ fontSize: 12.5, color: T.muted }}>
              Your referral links are being generated. Reload in a moment.
            </div>
          )}
        </div>
      )}

      {/* Reward history — shown in both variants: earned months must always be visible */}
      {program.rewards.length > 0 && (
        <div>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={14} /> Reward history
          </div>
          {program.rewards.map((r) => (
            <div
              key={r.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                padding: "8px 0",
                borderBottom: `1px solid ${T.border}`,
                fontSize: 12.5,
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>
                  {(r.days_granted / 30).toFixed(r.days_granted % 30 === 0 ? 0 : 1)} free month
                  {" "}({r.qualifying_count} qualifying referrals)
                </div>
                <div style={{ color: T.muted, fontSize: 11.5 }}>
                  {new Date(r.granted_from).toLocaleDateString()} →{" "}
                  {new Date(r.granted_until).toLocaleDateString()}
                </div>
              </div>
              <Badge variant="gold">Earned</Badge>
            </div>
          ))}
        </div>
      )}

      {toast && <ToastBanner message={toast} />}
    </Card>
  );
}

function LinkRow({
  icon,
  title,
  note,
  token,
  url,
  onCopy,
}: {
  icon: React.ReactNode;
  title: string;
  note: string;
  token: string;
  url: string;
  onCopy: (url: string) => void;
}) {
  return (
    <div style={{ padding: 10, borderRadius: 10, background: T.surface, border: `1px solid ${T.border}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
            {icon} {title}
          </div>
          <code style={{ fontSize: 12, color: T.cyan }}>{token}</code>
        </div>
        <Button size="sm" variant="cyan" onClick={() => onCopy(url)}>
          Copy link
        </Button>
      </div>
      <div style={{ fontSize: 11.5, color: T.muted, marginTop: 6 }}>{note}</div>
      <div style={{ fontSize: 11, color: T.muted, marginTop: 4, wordBreak: "break-all", display: "flex", alignItems: "center", gap: 5 }}>
        <Link2 size={11} /> {url}
      </div>
    </div>
  );
}
