"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { T, Button } from "@breedhub/ui";
import { PawPrint, Link2, Gift, Handshake } from "lucide-react";
import { parseReferralToken } from "@breedhub/shared";

export default function JoinPage() {
  return (
    <Suspense fallback={null}>
      <JoinPageInner />
    </Suspense>
  );
}

function JoinPageInner() {
  const params = useSearchParams();
  const router = useRouter();
  const ref = params.get("ref") ?? "";
  const parsed = ref ? parseReferralToken(ref) : null;
  const [confirmed, setConfirmed] = useState(false);

  const go = () => {
    router.push(`/signup?ref=${encodeURIComponent(ref)}`);
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: `radial-gradient(ellipse at 50% 30%, rgba(0,212,255,0.1), ${T.void} 65%)` }}>
      <div style={{ maxWidth: 480, width: "100%" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ width: 64, height: 64, margin: "0 auto 8px", borderRadius: 18, background: `linear-gradient(135deg, ${T.cyan}, ${T.violet})`, display: "flex", alignItems: "center", justifyContent: "center" }}><PawPrint size={32} color="#fff" /></div>
          <span className="font-display" style={{ fontSize: 26, fontWeight: 700 }}>BreedHub</span>
        </div>
        <div className="card slide-up" style={{ padding: 28, textAlign: "center" }}>
          {!parsed ? (
            <>
              <div style={{ marginBottom: 12, display: "flex", justifyContent: "center" }}><Link2 size={44} color={T.cyan} /></div>
              <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Join BreedHub</h1>
              <p style={{ color: T.muted, fontSize: 14, lineHeight: 1.7, marginBottom: 20 }}>
                Create a free account to discover dogs, follow breeders, and explore the marketplace.
              </p>
              <Link href="/signup">
                <Button variant="cyan" size="lg" className="btn-block">Create account</Button>
              </Link>
            </>
          ) : (
            <>
              <div style={{ marginBottom: 12, display: "flex", justifyContent: "center" }}>{parsed.kind === "promo" ? <Gift size={44} color={T.gold} /> : <Handshake size={44} color={T.cyan} />}</div>
              <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
                {parsed.kind === "promo" ? "You've found a free month!" : "You've been invited to BreedHub"}
              </h1>
              <p style={{ color: T.muted, fontSize: 14, lineHeight: 1.7, marginBottom: 8 }}>
                {parsed.kind === "promo"
                  ? "Create a breeder account through this link and your first month is free."
                  : "Create a free account to start discovering dogs and connecting with breeders."}
              </p>
              <div style={{ background: T.surface, borderRadius: 10, padding: "8px 12px", marginBottom: 24, fontSize: 12, color: T.cyan, wordBreak: "break-all" }}>
                Ref: {parsed.raw}
              </div>
              <Button variant={parsed.kind === "promo" ? "gold" : "cyan"} size="lg" className="btn-block" onClick={go}>
                {confirmed ? "Redirecting…" : "Create account — claim it"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}