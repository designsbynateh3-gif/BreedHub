"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Field, Input, ErrorBanner } from "@breedhub/ui";
import { KeyRound } from "lucide-react";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const client = getSupabaseBrowser();
    client.auth.getSession().then(({ data }) => {
      if (!data.session) {
        setError("This password reset link is invalid or has expired. Request a new one.");
        setLoading(false);
      } else {
        setLoading(false);
      }
    });
  }, []);

  const submit = async () => {
    setError(null);
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirmation) return setError("Passwords do not match.");
    const client = getSupabaseBrowser();
    const { error: upErr } = await client.auth.updateUser({ password });
    if (upErr) return setError(upErr.message);
    await client.auth.signOut();
    router.push("/login?pwd=updated");
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: T.void }}>
      <div className="card slide-up" style={{ padding: 28, width: "100%", maxWidth: 420 }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div style={{ textAlign: "center", marginBottom: 8 }}><KeyRound size={40} color={T.cyan} /></div>
          <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>Set a new password</h1>
        </div>
        <ErrorBanner message={error} />
        {loading ? (
          <p style={{ color: T.muted, fontSize: 14, textAlign: "center" }}>Validating link…</p>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            <Field label="New password">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
            </Field>
            <Field label="Confirm password">
              <Input type="password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="Repeat password" />
            </Field>
            <Button variant="cyan" onClick={submit} disabled={!!error && !loading} className="btn-block">
              Update password
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}