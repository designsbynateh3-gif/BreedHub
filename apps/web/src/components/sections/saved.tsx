"use client";
import { useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Card, Avatar, EmptyState, Tabs, Spinner } from "@breedhub/ui";
import { Bookmark, Dog, PawPrint, FileText } from "lucide-react";
import { useAuthUser, useQuery } from "@/lib/hooks";
import type { Database } from "@breedhub/shared";

type SavedRow = Database["public"]["Tables"]["saved_items"]["Row"];

interface SavedEntry {
  id: string;
  createdAt: string;
  targetType: string;
  targetId: string;
  title: string;
  sub: string;
  thumb: string | null;
  image?: { kind: string } | null;
}

export default function SavedSection() {
  const { user } = useAuthUser();
  const [tab, setTab] = useState("all");

  const { data, loading, refresh } = useQuery<SavedEntry[]>(
    async (client) => {
      if (!user) return [];
      const { data: saved } = await client
        .from("saved_items")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      const rows = (saved ?? []) as SavedRow[];

      const dogIds = rows.filter((r) => r.target_type === "dog").map((r) => r.target_id as string);
      const listingIds = rows.filter((r) => r.target_type === "listing").map((r) => r.target_id as string);
      const breederIds = rows.filter((r) => r.target_type === "breeder").map((r) => r.target_id as string);
      const postIds = rows.filter((r) => r.target_type === "post").map((r) => r.target_id as string);

      const [dogs, listings, breeders, posts] = await Promise.all([
        dogIds.length
          ? client.from("dogs").select("id,name,breed_text")
          : Promise.resolve({ data: [] }),
        listingIds.length
          ? client.from("marketplace_listings").select("id,title,breed_text")
          : Promise.resolve({ data: [] }),
        breederIds.length
          ? client.from("profiles").select("id,display_name,kennel_name")
          : Promise.resolve({ data: [] }),
        postIds.length ? client.from("posts").select("id,text") : Promise.resolve({ data: [] }),
      ]);

      const dogMap = new Map((dogs.data ?? []).map((d) => [d.id, d]));
      const listingMap = new Map((listings.data ?? []).map((l) => [l.id, l]));
      const breederMap = new Map((breeders.data ?? []).map((b) => [b.id, b]));
      const postMap = new Map((posts.data ?? []).map((p) => [p.id, p]));

      return rows.map((r) => {
        const d = dogMap.get(r.target_id as string);
        const l = listingMap.get(r.target_id as string);
        const b = breederMap.get(r.target_id as string);
        const p = postMap.get(r.target_id as string);
        if (r.target_type === "dog")
          return { id: r.id, createdAt: r.created_at, targetType: "dog", targetId: r.target_id as string, title: d?.name ?? "Dog", sub: d?.breed_text ?? "", thumb: null, image: { kind: "dog" } };
        if (r.target_type === "listing")
          return { id: r.id, createdAt: r.created_at, targetType: "listing", targetId: r.target_id as string, title: l?.title ?? "Listing", sub: l?.breed_text ?? "", thumb: null, image: { kind: "listing" } };
        if (r.target_type === "breeder")
          return { id: r.id, createdAt: r.created_at, targetType: "breeder", targetId: r.target_id as string, title: b?.display_name ?? "Breeder", sub: b?.kennel_name ?? "Kennel", thumb: null, image: { kind: "breeder" } };
        if (r.target_type === "post")
          return { id: r.id, createdAt: r.created_at, targetType: "post", targetId: r.target_id as string, title: "Post", sub: (p?.text ?? "").slice(0, 60), thumb: null, image: null };
        return { id: r.id, createdAt: r.created_at, targetType: r.target_type, targetId: r.target_id as string, title: r.target_type, sub: "", thumb: null, image: null };
      });
    },
    [user?.id],
  );

  const remove = async (entry: SavedEntry) => {
    const client = getSupabaseBrowser();
    await client.from("saved_items").delete().eq("id", entry.id);
    refresh();
  };

  const filtered = data?.filter((e) => tab === "all" || e.targetType === tab) ?? [];
  const hrefFor = (e: SavedEntry) =>
    e.targetType === "dog" ? `/dogs/${e.targetId}` : e.targetType === "listing" ? `/listings/${e.targetId}` : `/users/${e.targetId}`;

  return (
    <div style={{ maxWidth: 720 }}>
      <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 12 }}>Saved</h1>
      <Tabs
        items={[
          { id: "all", label: "All" },
          { id: "dog", label: "Dogs" },
          { id: "listing", label: "Listings" },
          { id: "breeder", label: "Breeders" },
        ]}
        active={tab}
        onChange={setTab}
        style={{ marginBottom: 16 }}
      />
      {loading && <Spinner size={28} />}
      {!loading && (!filtered || filtered.length === 0) && (
        <EmptyState icon={<Bookmark size={48} />} title="Nothing saved yet" hint="Tap the bookmark on any dog, listing, or breeder to keep it here." />
      )}
      {filtered.map((e) => (
        <Card key={e.id} style={{ padding: "12px 14px", marginBottom: 8, display: "flex", alignItems: "center", gap: 12 }}>
          <Link href={hrefFor(e)}>
            {e.targetType === "breeder" ? (
              <Avatar name={e.title} size={42} />
            ) : (
              <div style={{ width: 42, height: 42, borderRadius: 10, background: T.surface, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {e.targetType === "dog" ? <Dog size={22} /> : e.targetType === "listing" ? <PawPrint size={22} /> : <FileText size={22} />}
              </div>
            )}
          </Link>
          <Link href={hrefFor(e)} style={{ flex: 1, minWidth: 0, color: "inherit", textDecoration: "none" }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{e.title}</div>
            <div style={{ color: T.muted, fontSize: 12 }}>{e.sub}</div>
          </Link>
          <button className="react-btn" onClick={() => remove(e)} style={{ color: T.rose, fontSize: 12 }}>Remove</button>
        </Card>
      ))}
    </div>
  );
}