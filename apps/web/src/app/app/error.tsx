"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { T, Card, Button } from "@breedhub/ui";
import { getSupabaseBrowser } from "@breedhub/shared";
import { AlertTriangle, ShieldCheck } from "lucide-react";

/**
 * Error boundary INSIDE the app shell, so the navigation stays usable.
 *
 * `getAuthenticatedContext()` throws for accounts that are banned or currently
 * suspended. Previously that surfaced as an unhandled server error; a user whose
 * account was restricted deserves a clear explanation and a way out rather than
 * a crash screen — and a restricted account must not be able to keep using the
 * app by reloading.
 */
export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const message = error.message ?? "";
  const restricted = /banned|suspended/i.test(message);

  const signOut = async () => {
    await getSupabaseBrowser().auth.signOut();
    router.replace("/login");
  };

  return (
    <div style={{ maxWidth: 560, margin: "48px auto" }}>
      <Card style={{ padding: 24, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
          {restricted ? <ShieldCheck size={40} color={T.gold} /> : <AlertTriangle size={40} color={T.rose} />}
        </div>
        <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>
          {restricted ? "Your account is restricted" : "We couldn't load this page"}
        </h1>
        <p style={{ color: T.muted, fontSize: 14, lineHeight: 1.7, marginBottom: 20 }}>
          {restricted
            ? `${message} If you believe this is a mistake, reply to any BreedHub email and our team will review it.`
            : message || "This is usually temporary. Try again, or head back to the feed."}
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          {!restricted && (
            <Button variant="cyan" onClick={reset}>
              Try again
            </Button>
          )}
          {restricted ? (
            <Button variant="ghost" onClick={signOut}>
              Sign out
            </Button>
          ) : (
            <Link href="/app/feed">
              <Button variant="ghost">Back to feed</Button>
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
