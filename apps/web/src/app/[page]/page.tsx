"use client";
import Link from "next/link";
import { notFound } from "next/navigation";
import { useParams } from "next/navigation";
import { getLegalDoc } from "@/lib/legal";
import { T, Badge } from "@breedhub/ui";
import { PawPrint } from "lucide-react";
import { useMemo } from "react";

export default function LegalPage() {
  const { page } = useParams<{ page: string }>();
  const doc = useMemo(() => getLegalDoc(page), [page]);
  if (!doc) return notFound();

  return (
    <div style={{ minHeight: "100vh" }}>
      <nav className="glass" style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 24px", borderBottom: `1px solid ${T.border}`, position: "sticky", top: 0, zIndex: 50 }}>
        <span style={{ display: "flex", alignItems: "center" }}><PawPrint size={20} color={T.cyan} /></span>
        <Link href="/" className="font-display" style={{ fontWeight: 700, fontSize: 18 }}>
          BreedHub
        </Link>
        <Link href="/" style={{ marginLeft: "auto", color: T.cyan, fontSize: 14 }}>← Back to home</Link>
      </nav>
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 24px" }}>
        <Badge variant="muted" className="mb">Legal &amp; policies</Badge>
        <h1 className="font-display" style={{ fontSize: 36, fontWeight: 700, margin: "12px 0 4px" }}>{doc.title}</h1>
        <p style={{ color: T.muted, fontSize: 13, marginBottom: 28 }}>Last updated {doc.updated}</p>
        {doc.sections.map((s) => (
          <section key={s.h} style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 8 }}>{s.h}</h2>
            {s.body.map((p, i) => (
              <p key={i} style={{ color: T.muted, fontSize: 14, lineHeight: 1.8, marginBottom: 8 }}>{p}</p>
            ))}
          </section>
        ))}
      </main>
    </div>
  );
}