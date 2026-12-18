"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Badge, Spinner, useToast, ToastBanner, EmptyState } from "@breedhub/ui";
import { Bookmark, MessageCircle, Dog, Send } from "lucide-react";
import { useAuthUser, useQuery } from "@/lib/hooks";
import InquiryDialog from "@/components/InquiryDialog";
import { ageFromBirthDate } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type DogRow = Database["public"]["Tables"]["dogs"]["Row"];

export default function DogDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthUser();
  const { toast, show } = useToast();
  const [saved, setSaved] = useState(false);
  const [inquiring, setInquiring] = useState(false);

  const { data, loading } = useQuery<DogRow & { breed: { name: string; slug: string } | null; owner: { display_name: string; id: string; handle: string; avatar_url: string | null; kennel_name: string | null } | null }>(
    async (client) => {
      const { data } = await client
        .from("dogs")
        .select("*, breed:breeds(name,slug), owner:profiles(display_name,id,handle,avatar_url,kennel_name)")
        .eq("id", id)
        .single();
      if (data) {
        const { data: savedRows } = await client.from("saved_items").select("id").eq("user_id", user?.id ?? "").eq("target_type", "dog").eq("target_id", id);
        setSaved((savedRows ?? []).length > 0);
      }
      return data as never;
    },
    [id, user?.id],
  );

  const { data: media } = useQuery<string[]>(
    async (client) => ((await client.from("dog_media").select("url,kind").eq("dog_id", id).order("sort_order")).data ?? []).map((m) => m.url),
    [id],
  );

  const toggleSave = async () => {
    if (!user) return show("Sign in to save dogs.");
    const client = getSupabaseBrowser();
    if (saved) {
      await client.from("saved_items").delete().eq("user_id", user.id).eq("target_type", "dog").eq("target_id", id);
      setSaved(false);
    } else {
      await client.from("saved_items").insert({ user_id: user.id, target_type: "dog", target_id: id });
      setSaved(true);
      show("Saved to your collection");
    }
  };

  const messageOwner = async () => {
    if (!user) return show("Sign in to message members.");
    if (!data?.owner) return show("This dog has no public owner to message.");
    if (data.owner.id === user.id) return show("That's your own dog.");
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipientId: data.owner.id,
        text: `Hi! I'm interested in ${data.name}${data.breed?.name ? ` (${data.breed.name})` : ""}.`,
        contextType: "dog",
        contextId: data.id,
      }),
    });
    const payload = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = `/app/messages?id=${payload.conversationId}`;
    else show(payload.error ?? "Could not start a conversation.");
  };

  if (loading || !data) return <div style={{ display: "flex", justifyContent: "center", padding: 80 }}><Spinner size={32} /></div>;

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 16px" }}>
      <Link href="/app/discover" style={{ color: T.cyan, fontSize: 13 }}>← Back to Discover</Link>
      <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "12px 0 4px", flexWrap: "wrap" }}>
        <h1 className="font-display" style={{ fontSize: 30, fontWeight: 800 }}>{data.name}</h1>
        <Badge variant="muted">{data.sex === "female" ? "♀ Female" : "♂ Male"}</Badge>
        {data.is_stud && <Badge variant="cyan">★ Stud</Badge>}
        {data.is_breeding_female && <Badge variant="rose">♥ Breeding female</Badge>}
      </div>
      <p style={{ color: T.muted, fontSize: 14, marginBottom: 20 }}>
        {data.breed?.name ?? data.breed_text ?? "Mixed Breed"} · {data.age_text ?? (data.birth_date ? ageFromBirthDate(data.birth_date) : "Age unknown")}
      </p>

      <div style={{ display: "grid", gap: 14 }}>
        {media && media.length > 0 ? (
          media.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u + i} src={u} alt={data.name} style={{ width: "100%", borderRadius: 16, aspectRatio: "4/3", objectFit: "cover", border: `1px solid ${T.border}` }} />
          ))
        ) : (
          <div style={{ width: "100%", aspectRatio: "4/3", borderRadius: 16, background: T.surface, display: "flex", alignItems: "center", justifyContent: "center" }}><Dog size={96} opacity={0.35} /></div>
        )}
      </div>

      <div style={{ display: "flex", gap: 12, margin: "20px 0", flexWrap: "wrap" }}>
        <Button variant={saved ? "gold" : "cyan"} onClick={toggleSave}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Bookmark size={15} /> {saved ? "Saved" : "Save dog"}</span></Button>
        <Button variant="ghost" onClick={messageOwner}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><MessageCircle size={15} /> Message owner</span></Button>
        {data.owner && user?.id !== data.owner.id && (
          <Button variant="ghost" onClick={() => (user ? setInquiring(true) : show("Sign in to send an inquiry."))}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Send size={15} /> Send inquiry</span>
          </Button>
        )}
      </div>

      <div className="card" style={{ padding: 20 }}>
        <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 12 }}>About {data.name}</div>
        {data.description && <p style={{ fontSize: 14, lineHeight: 1.7, color: T.muted, marginBottom: 12 }}>{data.description}</p>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {data.temperament?.length ? <Info label="Temperament" value={data.temperament.join(", ")} /> : null}
          {data.size ? <Info label="Size" value={data.size} /> : null}
          {data.coat ? <Info label="Coat" value={data.coat} /> : null}
          {data.color ? <Info label="Color" value={data.color} /> : null}
          <Info label="Microchipped" value={data.microchipped ? "Yes" : "No"} />
          <Info label="Health verified" value={data.health_verified ? "Yes" : "No"} />
          {data.registration_number ? <Info label="Registration" value={data.registration_number} /> : null}
        </div>
      </div>

      <div className="card" style={{ padding: 20, marginTop: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 12 }}>Breeder</div>
        {data.owner ? (
          <Link href={`/users/${data.owner.id}`} style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none", color: "inherit" }}>
            <AvatarCircle name={data.owner.display_name} url={data.owner.avatar_url} />
            <div>
              <div style={{ fontWeight: 700 }}>{data.owner.display_name} {data.owner.kennel_name && <span style={{ color: T.muted }}>· {data.owner.kennel_name}</span>}</div>
              <div style={{ color: T.muted, fontSize: 13 }}>@{data.owner.handle}</div>
            </div>
          </Link>
        ) : (
          <EmptyState icon="?" title="Breeder not found" />
        )}
      </div>
      {data.owner && (
        <InquiryDialog
          open={inquiring}
          onClose={() => setInquiring(false)}
          breederId={data.owner.id}
          breederName={data.owner.kennel_name ?? data.owner.display_name}
          dogId={data.id}
          subjectLabel={data.name}
          defaultMessage={`Hi! I'm interested in ${data.name}${
            data.breed?.name ? ` (${data.breed.name})` : ""
          }. Could you tell me more about availability, health testing, and registration?`}
        />
      )}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}

function AvatarCircle({ name, url }: { name: string; url?: string | null }) {
  if (url) return <img src={url} alt={name} style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }} />;
  return <div style={{ width: 44, height: 44, borderRadius: "50%", background: T.surface, border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 16 }}>{name[0]}</div>;
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ color: T.muted, fontSize: 12 }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 600 }}>{value}</div>
    </div>
  );
}