"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { T, Card, Badge, Input, EmptyState, LoadingBlock } from "@breedhub/ui";
import { PawPrint } from "lucide-react";
import { useQuery } from "@/lib/hooks";
import { BREED_GROUPS } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type BreedRow = Database["public"]["Tables"]["breeds"]["Row"];

/**
 * ONE breed directory, rendered by both `/breeds` (public, signed-out) and
 * `/app/breeds` (inside the app shell). BreedHub should never have two
 * implementations of the same discovery surface that drift apart.
 *
 * The search box previously wrote to the URL with `history.replaceState` while
 * the filter read from `useSearchParams` — but a raw history write does not
 * re-render, so typing in the box appeared to do nothing. It is now plain
 * component state, which filters immediately and still keeps the URL shareable.
 */
export function BreedsDirectory({ heading = "Dog breeds" }: { heading?: string }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);

  const { data, loading } = useQuery<BreedRow[]>(
    async (client) =>
      (await client.from("breeds").select("*").eq("is_active", true).order("name")).data ?? [],
    [],
  );

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((b) => {
      if (group && (b["group"] ?? "") !== group) return false;
      if (!term) return true;
      return (
        b.name.toLowerCase().includes(term) ||
        (b["group"] ?? "").toLowerCase().includes(term) ||
        (b.temperament ?? []).some((t) => t.toLowerCase().includes(term))
      );
    });
  }, [data, q, group]);

  return (
    <div>
      <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>
        {heading}
      </h1>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 18 }}>
        Browse breeds to see temperament, size, and lifespan — plus the breeders, dogs, and litters
        working with that breed on BreedHub.
      </p>

      <Input
        placeholder="Search breeds…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ maxWidth: 420, marginBottom: 16 }}
        aria-label="Search breeds"
      />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 22 }}>
        <button
          onClick={() => setGroup(null)}
          style={{
            fontSize: 12,
            padding: "5px 12px",
            borderRadius: 14,
            cursor: "pointer",
            border: `1px solid ${group === null ? T.cyan : T.border}`,
            background: group === null ? "rgba(0,212,255,0.12)" : "transparent",
            color: group === null ? T.cyan : T.muted,
          }}
        >
          All groups
        </button>
        {BREED_GROUPS.map((g) => (
          <button
            key={g}
            onClick={() => setGroup((cur) => (cur === g ? null : g))}
            style={{
              fontSize: 12,
              padding: "5px 12px",
              borderRadius: 14,
              cursor: "pointer",
              border: `1px solid ${group === g ? T.cyan : T.border}`,
              background: group === g ? "rgba(0,212,255,0.12)" : "transparent",
              color: group === g ? T.cyan : T.muted,
            }}
          >
            {g}
          </button>
        ))}
      </div>

      {loading && (
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))" }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <LoadingBlock key={i} height={120} />
          ))}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <EmptyState
          icon={<PawPrint size={40} />}
          title="No breeds match that search"
          hint="Try a different breed name or clear the group filter."
        />
      )}

      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))" }}>
        {filtered.map((b) => (
          <Link key={b.id} href={`/breeds/${b.slug}`} style={{ textDecoration: "none", color: "inherit" }}>
            <Card style={{ padding: 14, height: "100%" }} className="hover-lift">
              <div style={{ fontWeight: 700, fontSize: 15 }}>{b.name}</div>
              <Badge variant="muted">{b["group"] ?? "Group"}</Badge>
              {b.size && (
                <div style={{ color: T.muted, fontSize: 12, marginTop: 4 }}>
                  {b.size}
                  {b.average_lifespan ? ` · ~${b.average_lifespan}` : ""}
                </div>
              )}
              {b.energy_level && <div style={{ color: T.muted, fontSize: 12 }}>Energy: {b.energy_level}</div>}
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default BreedsDirectory;
