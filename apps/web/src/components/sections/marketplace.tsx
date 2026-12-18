"use client";
import { useState } from "react";
import Link from "next/link";
import { T, Chip, Card, EmptyState, Button, Badge } from "@breedhub/ui";
import { ShoppingBag, PawPrint } from "lucide-react";
import { useQuery } from "@/lib/hooks";
import { formatMoney, LISTING_STATUS_LABELS } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type ListingRow = Database["public"]["Tables"]["marketplace_listings"]["Row"];
type BreedRow = Database["public"]["Tables"]["breeds"]["Row"];

export default function MarketplaceSection() {
  const [breedId, setBreedId] = useState<string | null>(null);
  const [sex, setSex] = useState<"male" | "female" | "any">("any");

  const { data: breeds } = useQuery<Array<Pick<BreedRow, "id" | "name">>>(
    async (client) => (await client.from("breeds").select("id,name").eq("is_active", true).order("name")).data ?? [],
    [],
  );

  const { data: listings, loading } = useQuery<
    Array<ListingRow & { breed: Pick<BreedRow, "name"> | null; thumb: string | null; breeder: { display_name: string; kennel_name: string | null } | null }>
  >(async (client) => {
    let query = client
      .from("marketplace_listings")
      .select("*, breed:breeds(name), breeder:profiles(display_name,kennel_name)")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .range(0, 100);
    if (breedId) query = query.eq("breed_id", breedId);
    if (sex !== "any") query = query.eq("sex", sex);
    const { data } = await query;
    const ids = (data ?? []).map((l: ListingRow) => l.id);
    const { data: media } = await client
      .from("listing_media")
      .select("listing_id,url,sort_order")
      .in("listing_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const thumb = new Map<string, string>();
    for (const m of media ?? []) if (!thumb.has(m.listing_id)) thumb.set(m.listing_id, m.url);
    return (data as unknown as Array<ListingRow & { breed: MarketplaceListing["breed"]; breeder: MarketplaceListing["breeder"] }>).map((l) => ({
      ...l,
      thumb: thumb.get(l.id) ?? null,
    }));
  }, [breedId, sex]);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
        <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>Marketplace</h1>
        <Link href="/app/breeder-center?tab=listings&action=new">
          <Button size="sm">＋ Create listing</Button>
        </Link>
      </div>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>Upcoming & available puppies from responsible breeders.</p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {["any", "male", "female"].map((s) => (
          <Chip key={s} active={sex === s} onClick={() => setSex(s as typeof sex)}>{s === "any" ? "All" : s === "male" ? "Males" : "Females"}</Chip>
        ))}
        <span style={{ width: 10 }} />
        <Chip active={!breedId} onClick={() => setBreedId(null)}>All breeds</Chip>
        {breeds?.map((b) => (
          <Chip key={b.id} active={breedId === b.id} onClick={() => setBreedId(b.id)}>{b.name}</Chip>
        ))}
      </div>

      {loading && <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))" }}>{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="shimmer" style={{ height: 300 }} />)}</div>}

      {!loading && (!listings || listings.length === 0) && (
        <EmptyState icon={<ShoppingBag size={48} />} title="No listings match" hint="Try widening your filters, or check back soon for new litters." />
      )}

      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))" }}>
        {listings?.map((l) => (
          <Link key={l.id} href={`/listings/${l.id}`} style={{ textDecoration: "none", color: "inherit" }}>
            <Card style={{ padding: 10, height: "100%" }} className="hover-lift">
              <div style={{ width: "100%", aspectRatio: "4/3", borderRadius: 12, overflow: "hidden", background: T.surface, marginBottom: 10, position: "relative" }}>
                {l.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={l.thumb} alt={l.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}><PawPrint size={64} opacity={0.35} /></div>
                )}
                {l.has_3d && (
                  <span style={{ position: "absolute", top: 8, right: 8, background: "rgba(0,0,0,0.6)", borderRadius: 8, padding: "3px 8px", fontSize: 11, color: T.cyan }}>◉ 3D</span>
                )}
              </div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {l.title} {l.sex && <span style={{ fontSize: 11, color: l.sex === "female" ? T.rose : T.cyan }}>{l.sex === "female" ? "♀" : "♂"}</span>}
              </div>
              <div style={{ color: T.muted, fontSize: 12 }}>{l.breed?.name ?? l.breed_text}</div>
              <div style={{ color: T.muted, fontSize: 12 }}>{l.location ?? "Location on request"}</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                <span className="font-display" style={{ fontWeight: 800, color: T.gold }}>{formatMoney(l.price_cents, l.currency)}</span>
                <Badge variant={l.sex === "female" ? "rose" : "cyan"}>{LISTING_STATUS_LABELS[l.status as keyof typeof LISTING_STATUS_LABELS]}</Badge>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

type MarketplaceListing = Array<ListingRow & { breed: { name: string } | null; thumb: string | null; breeder: { display_name: string; kennel_name: string | null } | null }>[number];