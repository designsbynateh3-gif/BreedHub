"use client";
import Link from "next/link";
import { T } from "@breedhub/ui";
import { PawPrint } from "lucide-react";
import BreedsDirectory from "@/components/BreedsDirectory";

export default function BreedsPage() {
  return (
    <div style={{ minHeight: "100vh" }}>
      <nav
        className="glass"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "12px 24px",
          borderBottom: `1px solid ${T.border}`,
          position: "sticky",
          top: 0,
          zIndex: 50,
        }}
      >
        <span style={{ display: "flex", alignItems: "center" }}>
          <PawPrint size={20} color={T.cyan} />
        </span>
        <Link href="/" className="font-display" style={{ fontWeight: 700, fontSize: 18 }}>
          BreedHub
        </Link>
        <Link href="/app/discover" style={{ marginLeft: "auto", color: T.cyan, fontSize: 14 }}>
          Explore the app →
        </Link>
      </nav>
      <main style={{ maxWidth: 900, margin: "0 auto", padding: "32px 24px" }}>
        <BreedsDirectory />
      </main>
    </div>
  );
}
