"use client";
import Link from "next/link";
import { T, Button } from "@breedhub/ui";
import { PawPrint } from "lucide-react";

/**
 * Route-level error boundary. Server code throws for genuinely exceptional
 * states (a suspended account, a failed data load); without a boundary Next
 * showed its own stack screen, which looks broken to a customer.
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: 24,
        background: T.void,
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
        <PawPrint size={26} color={T.cyan} />
        <span className="font-display" style={{ fontWeight: 700, fontSize: 20 }}>
          BreedHub
        </span>
      </span>
      <h1 className="font-display" style={{ fontSize: 30, fontWeight: 800, marginBottom: 8 }}>
        Something went wrong
      </h1>
      <p style={{ color: T.muted, fontSize: 14, maxWidth: 460, marginBottom: 8, lineHeight: 1.7 }}>
        {error.message || "We hit an unexpected problem loading this page."}
      </p>
      {error.digest && (
        <p style={{ color: T.muted, fontSize: 11, marginBottom: 18 }}>Reference: {error.digest}</p>
      )}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
        <Button variant="cyan" onClick={reset}>
          Try again
        </Button>
        <Link href="/app/feed">
          <Button variant="ghost">Back to BreedHub</Button>
        </Link>
      </div>
    </div>
  );
}
