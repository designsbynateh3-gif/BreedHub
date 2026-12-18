"use client";
import { useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { T, Badge, Spinner } from "@breedhub/ui";
import { PawPrint, Dog } from "lucide-react";
import { useQuery } from "@/lib/hooks";

export default function BreedDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: breed, loading } = useQuery<{
    id: string;
    name: string;
    group: string | null;
    description: string | null;
    size: string | null;
    temperament: string[] | null;
    average_lifespan: string | null;
    energy_level: string | null;
    coat: string | null;
  }>(
    async (client) => (await client.from("breeds").select("id,name,group,description,size,temperament,average_lifespan,energy_level,coat").eq("slug", slug).single()).data as never,
    [slug],
  );

  const { data: dogs } = useQuery<Array<{ id: string; name: string; age_text: string | null; sex: string }>>(
    async (client) => {
      const { data: breedRow } = await client.from("breeds").select("id").eq("slug", slug).single();
      if (!breedRow) return [];
      const { data } = await client
        .from("dogs")
        .select("id,name,age_text,sex")
        .eq("public", true)
        .eq("breed_id", breedRow.id)
        .limit(40);
      return (data as unknown as Array<{ id: string; name: string; age_text: string | null; sex: string }>) ?? [];
    },
    [slug],
  );

  if (loading || !breed) return <div style={{ display: "flex", justifyContent: "center", padding: 80 }}><Spinner size={32} /></div>;

  return (
    <div style={{ minHeight: "100vh" }}>
      <nav className="glass" style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 24px", borderBottom: `1px solid ${T.border}`, position: "sticky", top: 0, zIndex: 50 }}>
        <span style={{ display: "flex", alignItems: "center" }}><PawPrint size={20} color={T.cyan} /></span>
        <Link href="/" className="font-display" style={{ fontWeight: 700, fontSize: 18 }}>BreedHub</Link>
        <Link href="/breeds" style={{ marginLeft: "auto", color: T.cyan, fontSize: 14 }}>← All breeds</Link>
      </nav>
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "32px 24px" }}>
        <div style={{ width: "100%", aspectRatio: "16/9", borderRadius: 18, background: `linear-gradient(120deg, ${T.violet}33, ${T.cyan}33)`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 24 }}><Dog size={140} opacity={0.7} /></div>
        <h1 className="font-display" style={{ fontSize: 34, fontWeight: 800, marginBottom: 6 }}>{breed.name}</h1>
        <Badge variant="muted">{breed.group ?? "Breed"}</Badge>
        {breed.description && <p style={{ color: T.muted, fontSize: 15, lineHeight: 1.8, margin: "16px 0" }}>{breed.description}</p>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 28 }}>
          <Info label="Size" value={breed.size ?? "—"} />
          <Info label="Average lifespan" value={breed.average_lifespan ?? "—"} />
          <Info label="Energy level" value={breed.energy_level ?? "—"} />
          <Info label="Coat" value={breed.coat ?? "—"} />
          {breed.temperament && breed.temperament.length > 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <div style={{ color: T.muted, fontSize: 12, marginBottom: 6 }}>Temperament</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {breed.temperament.map((t) => <Badge key={t} variant="cyan">{t}</Badge>)}
              </div>
            </div>
          )}
        </div>
        {(dogs ?? []).length > 0 && (
          <>
            <h2 className="font-display" style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>Dogs of this breed</h2>
            <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))" }}>
              {dogs?.map((d) => (
                <Link key={d.id} href={`/dogs/${d.id}`} style={{ textDecoration: "none", color: "inherit" }}>
                  <div className="card" style={{ padding: 12 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{d.name}</div>
                    <div style={{ color: T.muted, fontSize: 12 }}>{d.sex === "female" ? "♀" : "♂"} {d.age_text ?? ""}</div>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="card" style={{ padding: 12 }}>
      <div style={{ color: T.muted, fontSize: 12 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 700 }}>{value}</div>
    </div>
  );
}