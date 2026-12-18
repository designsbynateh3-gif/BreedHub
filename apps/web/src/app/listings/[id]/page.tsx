"use client";
import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Badge, Spinner, Card, useToast, ToastBanner } from "@breedhub/ui";
import { PawPrint, MessageCircle, Send } from "lucide-react";
import { useAuthUser, useQuery } from "@/lib/hooks";
import InquiryDialog from "@/components/InquiryDialog";
import { formatMoney } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthUser();
  const { toast, show } = useToast();
  const [inquiring, setInquiring] = useState(false);

  const { data: listing, loading } = useQuery<Database["public"]["Tables"]["marketplace_listings"]["Row"] & { breed: { name: string } | null; breeder: { display_name: string; id: string; handle: string; kennel_name: string | null; avatar_url: string | null } | null }>(
    async (client) => (await client.from("marketplace_listings").select("*, breed:breeds(name), breeder:profiles(display_name,id,handle,kennel_name,avatar_url)").eq("id", id).single()).data as never,
    [id],
  );

  const { data: media } = useQuery<Array<{ url: string; kind: string }>>(
    async (client) => (await client.from("listing_media").select("url,kind").eq("listing_id", id).order("sort_order")).data ?? [],
    [id],
  );

  const messageBreeder = async () => {
    if (!user) return show("Sign in to contact breeders.");
    if (!listing?.breeder) return;
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipientId: listing.breeder.id,
        text: `Hi! I'm interested in your listing "${listing.title}". Is it still available?`,
        contextType: "listing",
        contextId: listing.id,
      }),
    });
    const data = await res.json();
    if (res.ok) window.location.href = `/app/messages?id=${data.conversationId}`;
    else show(data.error ?? "Could not start a conversation.");
  };

  if (loading || !listing) return <div style={{ display: "flex", justifyContent: "center", padding: 80 }}><Spinner size={32} /></div>;

  return (
    <div style={{ maxWidth: 780, margin: "0 auto", padding: "24px 16px" }}>
      <Link href="/app/marketplace" style={{ color: T.cyan, fontSize: 13 }}>← Back to Marketplace</Link>
      <div style={{ display: "flex", gap: 10, alignItems: "center", margin: "12px 0 6px", flexWrap: "wrap" }}>
        <h1 className="font-display" style={{ fontSize: 28, fontWeight: 800 }}>{listing.title}</h1>
        {listing.has_3d && <Badge variant="cyan">◉ 3D preview</Badge>}
      </div>
      <p style={{ color: T.muted, fontSize: 14, marginBottom: 18 }}>
        {listing.breed?.name ?? listing.breed_text ?? "Breed"} · {listing.location ?? "Location on request"}
      </p>

      {media && media.length > 0 ? (
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill,minmax(320px,1fr))" }}>
          {media.map((m, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={m.url + i} src={m.url} alt="" style={{ width: "100%", borderRadius: 16, aspectRatio: "4/3", objectFit: "cover", border: `1px solid ${T.border}` }} />
          ))}
        </div>
      ) : (
        <div style={{ width: "100%", aspectRatio: "4/3", borderRadius: 16, background: T.surface, display: "flex", alignItems: "center", justifyContent: "center" }}><PawPrint size={96} opacity={0.35} /></div>
      )}

      <Card style={{ padding: 20, marginTop: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="font-display" style={{ fontSize: 30, fontWeight: 800, color: T.gold }}>{formatMoney(listing.price_cents, listing.currency)}</div>
            <div style={{ color: T.muted, fontSize: 12 }}>Deposit required: {listing.deposit_required_cents != null ? formatMoney(listing.deposit_required_cents, listing.currency) : "Ask breeder"}</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button
              variant="cyan"
              onClick={() => (user ? setInquiring(true) : show("Sign in to send an inquiry."))}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Send size={15} /> Send inquiry
              </span>
            </Button>
            <Button variant="ghost" onClick={messageBreeder}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <MessageCircle size={15} /> Message breeder
              </span>
            </Button>
          </div>
        </div>
        {listing.description && (
          <p style={{ fontSize: 14, lineHeight: 1.7, color: T.muted, marginTop: 14, whiteSpace: "pre-wrap" }}>{listing.description}</p>
        )}
      </Card>

      {listing.breeder && (
        <Card style={{ padding: 16, marginTop: 14 }}>
          <Link href={`/users/${listing.breeder.id}`} style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none", color: "inherit" }}>
            {listing.breeder.avatar_url ? (
              <img src={listing.breeder.avatar_url} alt="" style={{ width: 46, height: 46, borderRadius: "50%", objectFit: "cover" }} />
            ) : (
              <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.surface, border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 17 }}>{(listing.breeder.display_name ?? "?")[0]}</div>
            )}
            <div>
              <div style={{ fontWeight: 700 }}>{listing.breeder.display_name}</div>
              <div style={{ color: T.muted, fontSize: 13 }}>{listing.breeder.kennel_name ?? `@${listing.breeder.handle}`}</div>
            </div>
          </Link>
        </Card>
      )}
      {listing.breeder && (
        <InquiryDialog
          open={inquiring}
          onClose={() => setInquiring(false)}
          breederId={listing.breeder.id}
          breederName={listing.breeder.kennel_name ?? listing.breeder.display_name}
          listingId={listing.id}
          dogId={listing.dog_id ?? null}
          subjectLabel={listing.title}
          defaultMessage={`Hi! I'm interested in "${listing.title}"${
            listing.price_cents ? ` (${formatMoney(listing.price_cents, listing.currency)})` : ""
          }. Could you tell me more about availability, health testing, and what's included?`}
        />
      )}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}