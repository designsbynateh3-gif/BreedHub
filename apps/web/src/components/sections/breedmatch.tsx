"use client";
import { useState } from "react";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Card, Button, Modal, Input, Badge, EmptyState, useToast, ToastBanner, Textarea } from "@breedhub/ui";
import { PawPrint } from "lucide-react";
import { useAuthUser, useQuery } from "@/lib/hooks";
import type { Database } from "@breedhub/shared";

type BpRow = Database["public"]["Tables"]["breeding_profiles"]["Row"];
type DogRow = Database["public"]["Tables"]["dogs"]["Row"];

interface BpCard extends BpRow {
  dog: Pick<DogRow, "id" | "name" | "sex" | "age_text" | "breed_text"> | null;
  owner: { display_name: string; id: string; handle: string } | null;
}

export default function BreedMatchSection() {
  const { user } = useAuthUser();
  const { toast, show } = useToast();
  const [inquiryFor, setInquiryFor] = useState<BpCard | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const { data: profiles, loading, refresh } = useQuery<BpCard[]>(
    async (client) => {
      const { data } = await client
        .from("breeding_profiles")
        .select("*, dog:dogs(id,name,sex,age_text,breed_text), owner:profiles(id,display_name,handle)")
        .eq("active", true)
        .eq("availability", "available")
        .neq("owner_id", user?.id ?? "")
        .order("updated_at", { ascending: false })
        .limit(60);
      return (data as unknown as BpCard[]) ?? [];
    },
    [user?.id],
  );

  const sendInquiry = async () => {
    if (!inquiryFor || !user) return;
    setSending(true);
    try {
      const client = getSupabaseBrowser();
      const { error } = await client.from("breeding_inquiries").insert({
        requesting_breeder_id: user.id,
        requesting_dog_id: null,
        receiving_breeder_id: inquiryFor.owner_id,
        proposed_dog_id: inquiryFor.dog_id,
        message: message.trim() || null,
        status: "pending",
      });
      if (error) throw new Error(error.message);
      show("Inquiry sent to the breeder");
      setInquiryFor(null);
      setMessage("");
    } catch (e) {
      show((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>BreedMatch</h1>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>
        A specialized network for responsible breeding connections. Send a stud or dam an inquiry.
      </p>

      {loading && <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))" }}>{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="shimmer" style={{ height: 180 }} />)}</div>}

      {!loading && (!profiles || profiles.length === 0) && (
        <EmptyState icon={<PawPrint size={48} />} title="No breeding matches yet" hint="Breeders will appear here when they make a stud or dam available." />
      )}

      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))" }}>
        {profiles?.map((p) => (
          <Card key={p.id} style={{ padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <div>
                <div style={{ fontWeight: 700 }}>{p.dog?.name ?? "Dog"}</div>
                <div style={{ color: T.muted, fontSize: 12 }}>
                  {p.dog?.breed_text ?? "Breed"} · {p.sex === "male" ? "Stud" : "Dam"}
                </div>
              </div>
              {p.is_stud && <Badge variant="cyan">★ Stud</Badge>}
              {p.is_female_available && <Badge variant="rose">♥ Available</Badge>}
            </div>
            <div style={{ color: T.muted, fontSize: 12, marginBottom: 6 }}>
              {p.location ?? "Location TBD"}
              {p.preferred_distance_miles ? ` · within ${p.preferred_distance_miles} mi` : ""}
            </div>
            {p.breeding_fee_cents != null && (
              <div className="font-display" style={{ color: T.gold, fontWeight: 700, marginBottom: 10 }}>
                ${(p.breeding_fee_cents / 100).toFixed(0)} fee
              </div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <Button size="sm" variant="cyan" onClick={() => setInquiryFor(p)}>Send inquiry</Button>
              <Button size="sm" variant="ghost" onClick={() => show(`@${p.owner?.handle ?? ""} · ${p.dog?.name ?? "dog"}`)}>View profile</Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={!!inquiryFor} onClose={() => setInquiryFor(null)} maxWidth={460}>
        <div style={{ padding: 8 }}>
          <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Breeding inquiry</h3>
          <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>
            About {inquiryFor?.dog?.name} ({inquiryFor?.dog?.age_text ?? "age unknown"}) with {inquiryFor?.owner?.display_name}.
          </p>
          <Textarea
            rows={4}
            placeholder="Your planned pairing, goals, health testing, timeline, or questions…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
            <Button variant="ghost" onClick={() => setInquiryFor(null)}>Cancel</Button>
            <Button variant="cyan" onClick={sendInquiry} disabled={sending}>{sending ? "Sending…" : "Send inquiry"}</Button>
          </div>
        </div>
      </Modal>
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}