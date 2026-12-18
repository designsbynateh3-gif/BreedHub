"use client";
import Link from "next/link";
import { T, Button } from "@breedhub/ui";
import { PawPrint } from "lucide-react";

/**
 * Branded 404. Before this existed a mistyped or stale link dropped the user on
 * Next's default page with no way back into BreedHub.
 */
export default function NotFound() {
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
      <h1 className="font-display" style={{ fontSize: 34, fontWeight: 800, marginBottom: 8 }}>
        We couldn&apos;t find that page
      </h1>
      <p style={{ color: T.muted, fontSize: 14, maxWidth: 420, marginBottom: 24, lineHeight: 1.7 }}>
        The link may be old, or the dog, litter, listing, or profile it pointed to may have been
        removed by its owner.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
        <Link href="/app/discover">
          <Button variant="cyan">Browse dogs</Button>
        </Link>
        <Link href="/app/marketplace">
          <Button variant="ghost">Marketplace</Button>
        </Link>
        <Link href="/breeds">
          <Button variant="ghost">Breed directory</Button>
        </Link>
      </div>
    </div>
  );
}
