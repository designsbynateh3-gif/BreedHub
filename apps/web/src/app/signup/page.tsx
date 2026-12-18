"use client";
import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Input, Field, ErrorBanner } from "@breedhub/ui";
import { Mail, PawPrint, Trophy } from "lucide-react";
import { validateReferralInput } from "@breedhub/shared";

function SignupInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountType, setAccountType] = useState<"buyer" | "breeder">("buyer");
  const [referral, setReferral] = useState(params.get("ref") ?? params.get("code") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingVerify, setPendingVerify] = useState(false);

  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError("Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Please enter a valid email.");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (referral && !validateReferralInput(referral)) return setError("That referral code doesn't look right.");

    setLoading(true);
    try {
      const client = getSupabaseBrowser();
      const { data, error: signupError } = await client.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: name, account_type: accountType },
        },
      });
      if (signupError) {
        setError(signupError.message || "Unable to create account.");
        setLoading(false);
        return;
      }
      const user = data.user;
      if (!user) {
        setLoading(false);
        setError("Account creation did not return a user.");
        return;
      }

      const res = await fetch("/api/auth/entitlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, email, referralToken: referral || null }),
      });
      await res.json().catch(() => null);

      if (data.session) {
        router.push("/onboarding?type=" + accountType);
      } else {
        setPendingVerify(true);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (pendingVerify) {
    return (
      <CenterCard>
        <div style={{ textAlign: "center" }}>
          <div style={{ textAlign: "center", marginBottom: 16 }}><Mail size={48} color={T.cyan} /></div>
          <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>
            Check your email
          </h1>
          <p style={{ color: T.muted, fontSize: 14, lineHeight: 1.7 }}>
            We sent a confirmation link to <strong style={{ color: T.text }}>{email}</strong>.
            Click it to verify your account, then sign in.
          </p>
          <Link href="/login">
            <Button variant="ghost" style={{ marginTop: 20 }}>Back to sign in</Button>
          </Link>
        </div>
      </CenterCard>
    );
  }

  return (
    <CenterCard>
      <Logo />
      <h1 className="font-display" style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Create your account</h1>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 20 }}>
        Free for dog lovers · Breeder accounts are subscription-based
      </p>
      <ErrorBanner message={error} />
      <div style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {[
            { id: "buyer" as const, label: "Dog Lover", icon: "paw", sub: "Discover, save & connect" },
            { id: "breeder" as const, label: "Breeder", icon: "cup", sub: "List, sell & grow" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setAccountType(t.id)}
              style={{
                padding: 14,
                borderRadius: 12,
                cursor: "pointer",
                border: `2px solid ${accountType === t.id ? T.cyan : T.border}`,
                background: accountType === t.id ? "rgba(0,212,255,0.1)" : T.surface,
                textAlign: "left",
                transition: "all 0.2s",
              }}
            >
              <div style={{ marginBottom: 6 }}>{t.icon === "paw" ? <PawPrint size={20} color={accountType === t.id ? T.cyan : T.muted} /> : <Trophy size={20} color={accountType === t.id ? T.gold : T.muted} />}</div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t.label}</div>
              <div style={{ fontSize: 11, color: T.muted }}>{t.sub}</div>
            </button>
          ))}
        </div>
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={accountType === "breeder" ? "Your name (kennel name added later)" : "Your name"} />
        </Field>
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <Field label="Referral code (optional)" hint={referral ? "Applied — promotional free month unlocked for breeders" : "Only if a breeder shared one with you"}>
          <Input value={referral} onChange={(e) => setReferral(e.target.value)} placeholder="e.g. DESTINYW or DESTINYW-FREE1M" />
        </Field>
        <Button variant="cyan" onClick={submit} disabled={loading} className="btn-block">
          {loading ? "Creating account…" : "Create Account"}
        </Button>
        <p style={{ textAlign: "center", fontSize: 13, color: T.muted }}>
          Already have an account? <Link href="/login" style={{ color: T.cyan }}>Sign in</Link>
        </p>
      </div>
    </CenterCard>
  );
}

function CenterCard({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: `radial-gradient(ellipse at 30% 60%, rgba(139,92,246,0.08), ${T.void} 60%)`,
      }}
    >
      <div className="card slide-up" style={{ padding: 28, width: "100%", maxWidth: 440 }}>
        {children}
      </div>
    </div>
  );
}

function Logo() {
  return (
    <div style={{ textAlign: "center", marginBottom: 20 }}>
      <div
        style={{
          width: 56,
          height: 56,
          margin: "0 auto 8px",
          borderRadius: 16,
          background: `linear-gradient(135deg, ${T.cyan}, ${T.violet})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 0 30px rgba(0,212,255,0.3)`,
        }}
      >
        <PawPrint size={24} color="#fff" />
      </div>
      <span className="font-display" style={{ fontSize: 24, fontWeight: 700 }}>BreedHub</span>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupInner />
    </Suspense>
  );
}