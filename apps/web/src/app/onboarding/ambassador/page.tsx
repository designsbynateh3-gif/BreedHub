"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Card, Input, Badge, ErrorBanner } from "@breedhub/ui";
import { Crown, ShieldCheck, Gift, TrendingUp } from "lucide-react";

/**
 * Dedicated Ambassador onboarding.
 *
 * This is NOT the ordinary Buyer signup with a role toggle. The Ambassador app
 * (and this page) run a separate flow whose entire purpose is to create the
 * account and then have the BACKEND provision the Ambassador role, permanent
 * complimentary Breeder access, the Ambassador profile, referral
 * infrastructure, and the Stripe Connect state.
 *
 * The client never decides the role. It presents a single-use invitation token
 * to `/api/provisioning/claim`; the server verifies the token, the invitation's
 * expiry and status, and that the signed-in account's email matches the
 * invitation, then grants the entitlements atomically.
 *
 * This page is not a public signup and there is no Ambassador program to apply
 * to — BreedHub has exactly one Ambassador. The invitation token is the only
 * way in, and it is held by that one person's app.
 */
export default function AmbassadorOnboardingPage() {
  return (
    <Suspense fallback={null}>
      <AmbassadorOnboardingInner />
    </Suspense>
  );
}

function AmbassadorOnboardingInner() {
  const params = useSearchParams();
  const router = useRouter();

  const [invite, setInvite] = useState(params.get("invite") ?? "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);

  useEffect(() => {
    const client = getSupabaseBrowser();
    client.auth.getUser().then(({ data }) => {
      setHasSession(!!data.user);
      if (data.user?.email) setEmail(data.user.email);
    });
  }, []);

  /** Redeem the invitation for the currently signed-in identity. */
  const claim = async (token: string) => {
    const res = await fetch("/api/provisioning/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; role?: string };
    if (!res.ok) throw new Error(data.error ?? "Could not activate this invitation.");
    return data.role;
  };

  const submitNewAccount = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (!invite.trim()) throw new Error("Your Ambassador invitation code is required.");
      if (!name.trim()) throw new Error("Please enter your name.");
      if (password.length < 8) throw new Error("Password must be at least 8 characters.");

      const client = getSupabaseBrowser();
      const { data, error: signupError } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: name.trim(), account_type: "ambassador" } },
      });
      if (signupError) throw new Error(signupError.message || "Unable to create your account.");

      const user = data.user;
      if (!user) throw new Error("Account creation did not return a user.");

      if (!data.session) {
        // Email confirmation is enabled. The invitation stays pending until the
        // user signs in and completes activation.
        setInfo(
          "Your account was created. Confirm your email address, then sign in here to activate your Ambassador access.",
        );
        return;
      }

      // Create the profile, then let the backend provision the role.
      await fetch("/api/auth/entitlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      }).catch(() => null);

      await claim(invite.trim());
      router.replace("/app/ambassador-center");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const submitExistingAccount = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (!invite.trim()) throw new Error("Your Ambassador invitation code is required.");
      await claim(invite.trim());
      router.replace("/app/ambassador-center");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: `radial-gradient(ellipse at 50% 25%, rgba(212,175,55,0.14), ${T.void} 62%)`,
      }}
    >
      <div style={{ maxWidth: 520, width: "100%" }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              margin: "0 auto 10px",
              borderRadius: 18,
              background: `linear-gradient(135deg, ${T.gold}, ${T.violet})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Crown size={32} color="#fff" />
          </div>
          <div className="font-display" style={{ fontSize: 24, fontWeight: 800 }}>
            BreedHub Ambassador
          </div>
          <div style={{ color: T.muted, fontSize: 13, marginTop: 4 }}>
            One BreedHub identity — your full Breeder tools plus the Ambassador Center.
          </div>
        </div>

        <Card style={{ padding: 24 }}>
          <div style={{ display: "grid", gap: 10, marginBottom: 20 }}>
            <Bullet icon={<ShieldCheck size={15} color={T.cyan} />} text="Ambassador role provisioned by BreedHub's backend" />
            <Bullet icon={<Crown size={15} color={T.gold} />} text="Permanent complimentary Breeder access — no subscription" />
            <Bullet icon={<TrendingUp size={15} color={T.green} />} text="60% of qualifying subscription profit, tracked in an auditable ledger" />
            <Bullet icon={<Gift size={15} color={T.violet} />} text="Standard and promotional free-month referral links with QR codes" />
          </div>

          <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
            <Badge variant="gold">Ambassador</Badge>
            <Badge variant="cyan">Breeder</Badge>
            <Badge variant="muted">Buyer</Badge>
          </div>

          <div style={{ display: "grid", gap: 12 }}>
            <div>
              <Label text="Ambassador invitation code" />
              <Input
                value={invite}
                onChange={(e) => setInvite(e.target.value)}
                placeholder="Paste the code from your invitation"
              />
            </div>

            {hasSession ? (
              <>
                <div style={{ fontSize: 12.5, color: T.muted }}>
                  Signed in{email ? ` as ${email}` : ""}. Activating will add Ambassador and Breeder access to this account.
                </div>
                <Button variant="gold" size="lg" className="btn-block" onClick={submitExistingAccount} disabled={busy}>
                  {busy ? "Activating…" : "Activate my Ambassador access"}
                </Button>
              </>
            ) : (
              <>
                <div>
                  <Label text="Your name" />
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
                </div>
                <div>
                  <Label text="Email" />
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@email.com"
                  />
                </div>
                <div>
                  <Label text="Password" />
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                  />
                </div>
                <div style={{ fontSize: 12, color: T.muted }}>
                  Use the email address your invitation was sent to — the invitation is bound to it.
                </div>
                <Button variant="gold" size="lg" className="btn-block" onClick={submitNewAccount} disabled={busy}>
                  {busy ? "Creating your account…" : "Create Ambassador account"}
                </Button>
              </>
            )}

            {info && (
              <div style={{ fontSize: 13, color: T.cyan, lineHeight: 1.6 }}>{info}</div>
            )}
            {error && <ErrorBanner message={error} />}
          </div>
        </Card>

        <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: T.muted }}>
          {hasSession ? (
            <span>
              Not you?{" "}
              <Link href="/login" style={{ color: T.cyan }}>
                Sign in with a different account
              </Link>
            </span>
          ) : (
            <span>
              Already have an Ambassador account?{" "}
              <Link href="/login" style={{ color: T.cyan }}>
                Sign in
              </Link>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function Label({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 12, color: T.muted, marginBottom: 5, fontWeight: 600 }}>{text}</div>
  );
}

function Bullet({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, color: T.text }}>
      <span style={{ marginTop: 2, flexShrink: 0 }}>{icon}</span>
      <span>{text}</span>
    </div>
  );
}
