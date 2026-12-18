"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Input, Field, ErrorBanner } from "@breedhub/ui";
import { PawPrint } from "lucide-react";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [showReset, setShowReset] = useState(false);

  const redirectNext = params.get("next") ?? "/app/feed";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const client = getSupabaseBrowser();
      const { error: authErr } = await client.auth.signInWithPassword({ email, password });
      if (authErr) {
        setError(authErr.message || "Invalid credentials.");
        setLoading(false);
        return;
      }
      router.push(redirectNext);
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const requestReset = async () => {
    if (!email) return setError("Enter your email first.");
    const client = getSupabaseBrowser();
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    if (error) return setError(error.message);
    setResetSent(true);
  };

  if (showReset && !resetSent) {
    return (
      <CenterCard>
        <Logo />
        <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Reset password</h1>
        <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>We&apos;ll send a reset link to your email.</p>
        <ErrorBanner message={error} />
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
        </Field>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <Button variant="ghost" onClick={() => { setShowReset(false); setError(null); }}>Back</Button>
          <Button variant="cyan" onClick={requestReset}>Send reset link</Button>
        </div>
      </CenterCard>
    );
  }

  if (resetSent) {
    return (
      <CenterCard>
        <Logo />
        <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Check your inbox</h1>
        <p style={{ color: T.muted, fontSize: 14, lineHeight: 1.7 }}>
          A password reset link has been sent to <strong style={{ color: T.text }}>{email}</strong>.
        </p>
        <Button variant="ghost" onClick={() => { setResetSent(false); setShowReset(false); }} style={{ marginTop: 16 }}>
          Back to sign in
        </Button>
      </CenterCard>
    );
  }

  return (
    <CenterCard>
      <Logo />
      <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Sign in to BreedHub</h1>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 20 }}>Welcome back.</p>
      <ErrorBanner message={error} />
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" required />
        </Field>
        <Field label="Password">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
        </Field>
        <p style={{ textAlign: "right", fontSize: 12 }}>
          <button type="button" onClick={() => setShowReset(true)} style={{ color: T.cyan, background: "none", border: "none", cursor: "pointer", fontSize: 12 }}>
            Forgot password?
          </button>
        </p>
        <Button variant="cyan" type="submit" disabled={loading} className="btn-block">
          {loading ? "Signing in…" : "Sign In"}
        </Button>
        <p style={{ textAlign: "center", fontSize: 13, color: T.muted }}>
          New here? <Link href="/signup" style={{ color: T.cyan }}>Create account</Link>
        </p>
      </form>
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
      <div style={{ width: 56, height: 56, margin: "0 auto 8px", borderRadius: 16, background: `linear-gradient(135deg, ${T.cyan}, ${T.violet})`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 30px rgba(0,212,255,0.3)" }}><PawPrint size={26} color="#fff" /></div>
      <span className="font-display" style={{ fontSize: 24, fontWeight: 700 }}>BreedHub</span>
    </div>
  );
}