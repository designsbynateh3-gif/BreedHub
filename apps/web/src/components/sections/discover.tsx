"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { T, Chip, Card, EmptyState } from "@breedhub/ui";
import { Compass, Dog } from "lucide-react";
import { useCurrentProfile, useQuery } from "@/lib/hooks";
import { ageFromBirthDate, matchesInterests, rankByInterests } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type DogRow = Database["public"]["Tables"]["dogs"]["Row"];
type BreedRow = Database["public"]["Tables"]["breeds"]["Row"];

export default function DiscoverSection() {
  const search = useSearchParams();
  const q = (search.get("q") ?? "").toLowerCase();
  const [breedFilter, setBreedFilter] = useState<string[]>([]);

  // The breeds this user said they care about — captured at onboarding or in
  // Settings and stored on the canonical profile row, so "For you" means the
  // same thing on the website and in every app.
  const { data: me } = useCurrentProfile();
  const interestKey = (me?.interests ?? []).join(",");
  const interests = useMemo(() => (interestKey ? interestKey.split(",") : []), [interestKey]);
  const [forYou, setForYou] = useState(false);
  const showForYou = forYou && interests.length > 0;

  const { data: breeds } = useQuery<Array<Pick<BreedRow, "id" | "name">>>(
    async (client) => (await client.from("breeds").select("id,name").eq("is_active", true).order("name")).data ?? [],
    [],
  );

  const { data: dogs, loading } = useQuery<
    Array<DogRow & { breed: Pick<BreedRow, "name" | "slug"> | null; thumb: string | null; owner: { display_name: string; handle: string } | null }>
  >(async (client) => {
    let query = client
      .from("dogs")
      .select("*, breed:breeds(name,slug), owner:profiles(display_name,handle)")
      .eq("public", true)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(120);
    if (breedFilter.length) query = query.in("breed_id", breedFilter);
    const { data } = await query;
    const ids = (data ?? []).map((d: DogRow) => d.id);
    const { data: media } = await client
      .from("dog_media")
      .select("dog_id,url,sort_order")
      .in("dog_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const thumb = new Map<string, string>();
    for (const m of media ?? []) {
      if (!thumb.has(m.dog_id)) thumb.set(m.dog_id, m.url);
    }
    return (data as unknown as Array<DogRow & { breed: DiscoverDog["breed"]; owner: DiscoverDog["owner"] }>).map((d) => ({
      ...d,
      thumb: thumb.get(d.id) ?? null,
    }));
  }, [breedFilter.join(",")]);

  const filtered = useMemo(() => {
    const matchesSearch = (d: DiscoverDog) =>
      d.name.toLowerCase().includes(q) ||
      (d.breed_text ?? "").toLowerCase().includes(q) ||
      (d.breed?.name ?? "").toLowerCase().includes(q) ||
      (d.owner?.display_name ?? "").toLowerCase().includes(q);

    const listed = (dogs ?? []).filter((d) => !q || matchesSearch(d));
    if (showForYou) {
      return listed.filter((d) => matchesInterests(interests, d.breed?.name, d.breed_text));
    }
    // With interests set, matching dogs float to the top while the rest stay
    // fully browsable underneath — personalization never hides the catalog.
    return rankByInterests(listed, interests, (d) => [d.breed?.name, d.breed_text]);
  }, [dogs, q, showForYou, interests]);

  return (
    <div>
      <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Discover</h1>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>
        {q ? `Search results for “${q}”` : "Explore dogs from verified breeders around the world."}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {interests.length > 0 && (
          <Chip active={forYou} onClick={() => setForYou((v) => !v)}>
            ★ For you ({interests.length})
          </Chip>
        )}
        <Chip active={breedFilter.length === 0} onClick={() => setBreedFilter([])}>All</Chip>
        {breeds?.map((b) => (
          <Chip key={b.id} active={breedFilter.includes(b.id)} onClick={() =>
            setBreedFilter((cur) =>
              cur.includes(b.id) ? cur.filter((x) => x !== b.id) : [...cur, b.id],
            )
          }>
            {b.name}
          </Chip>
        ))}
      </div>

      {loading && <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>{Array.from({ length: 6 }).map((_, i) => <Card key={i} className="shimmer" style={{ height: 240 }} />)}</div>}

      {!loading && filtered.length === 0 && (
        <EmptyState
          icon={<Compass size={48} />}
          title={showForYou ? "Nothing matches your interests yet" : q ? "No matches found" : "No dogs yet"}
          hint={
            showForYou
              ? "Turn off the For you filter to browse everything, or update your interests in Settings."
              : "Check back soon — breeders are adding dogs every day."
          }
        />
      )}

      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>
        {filtered.map((d) => (
          <Link key={d.id} href={`/dogs/${d.id}`} style={{ textDecoration: "none", color: "inherit" }}>
            <Card style={{ padding: 10, height: "100%", transition: "transform 0.2s, box-shadow 0.2s" }} className="hover-lift">
              <div style={{ width: "100%", aspectRatio: "1/1", borderRadius: 12, overflow: "hidden", background: T.surface, marginBottom: 10 }}>
                {d.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={d.thumb} alt={d.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}><Dog size={80} opacity={0.35} /></div>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{d.name}</div>
                  <div style={{ color: T.muted, fontSize: 12 }}>{d.breed?.name ?? d.breed_text ?? "Mixed"}</div>
                </div>
                <span style={{ fontSize: 11, color: d.sex === "female" ? T.rose : T.cyan }}>
                  {d.sex === "female" ? "♀" : "♂"} {d.age_text ?? (d.birth_date ? ageFromBirthDate(d.birth_date) : "")}
                </span>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

type DiscoverDog = Array<DogRow & { breed: { name: string; slug: string } | null; thumb: string | null; owner: { display_name: string; handle: string } | null }>[number];