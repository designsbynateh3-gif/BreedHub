"use client";
import { useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Card, Input, Field, Textarea, Badge, Tabs, StatCard, useToast, ToastBanner, EmptyState, Spinner, Modal } from "@breedhub/ui";
import { BarChart, Dog, PawPrint, ShoppingBag, Inbox as InboxIcon, AlertTriangle, Eye, Plus, MapPin, Circle, Check, Smartphone } from "lucide-react";
import { useAuthUser, useQuery } from "@/lib/hooks";
import ReferralProgramCard from "@/components/ReferralProgramCard";
import MarketplaceInbox from "@/components/MarketplaceInbox";
import { formatMoney, timeAgo, LISTING_STATUS_LABELS, DOG_BREEDING_STATUSES, DOG_BREEDING_STATUS_LABELS } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type DogRow = Database["public"]["Tables"]["dogs"]["Row"];
type LitterRow = Database["public"]["Tables"]["litters"]["Row"];
type ListingRow = Database["public"]["Tables"]["marketplace_listings"]["Row"];
type InquiryRow = Database["public"]["Tables"]["breeding_inquiries"]["Row"];

function TabLabel({ children }: { children: ReactNode }) {
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{children}</span>;
}

export default function BreederCenter() {
  const { user } = useAuthUser();
  const params = useSearchParams();
  const initial = params.get("tab") ?? "dashboard";
  const [tab, setTab] = useState(initial);

  if (!user) return <Spinner />;

  const tabs = [
    { id: "dashboard", label: <TabLabel><BarChart size={14} /> Dashboard</TabLabel> },
    { id: "dogs", label: <TabLabel><Dog size={14} /> Dogs</TabLabel> },
    { id: "litters", label: <TabLabel><PawPrint size={14} /> Litters</TabLabel> },
    { id: "listings", label: <TabLabel><ShoppingBag size={14} /> Listings</TabLabel> },
    { id: "inbox", label: <TabLabel><InboxIcon size={14} /> Inquiries</TabLabel> },
  ];

  return (
    <div>
      <h1 className="font-display" style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>Breeder Center</h1>
      <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>Your professional command center.</p>
      <Tabs items={tabs} active={tab} onChange={setTab} style={{ marginBottom: 16 }} />
      {tab === "dashboard" && <Dashboard user={user} />}
      {tab === "dogs" && <Dogs user={user} />}
      {tab === "litters" && <Litters user={user} />}
      {tab === "listings" && <Listings user={user} />}
      {tab === "inbox" && (
        <div style={{ display: "grid", gap: 28 }}>
          <MarketplaceInbox userId={user.id} />
          <div>
            <div style={{ alignItems: "center", display: "flex", gap: 10, marginBottom: 10 }}>
              <h2 style={{ fontSize: 17, fontWeight: 700 }}>BreedMatch inquiries</h2>
            </div>
            <Inbox user={user} />
          </div>
        </div>
      )}
    </div>
  );
}

function Dashboard({ user }: { user: { id: string } }) {
  const { data } = useQuery(async (client) => {
    const [dogs, litters, listings, views, subs] = await Promise.all([
      client.from("dogs").select("id", { count: "exact", head: true }).eq("owner_id", user.id).is("deleted_at", null),
      client.from("litters").select("id", { count: "exact", head: true }).eq("breeder_id", user.id),
      client.from("marketplace_listings").select("id", { count: "exact", head: true }).eq("breeder_id", user.id),
      client.from("marketplace_listings").select("views").eq("breeder_id", user.id).eq("status", "published"),
      client.from("subscriptions").select("status").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1),
    ]);
    const viewsTotal = (views.data ?? []).reduce((a, b) => a + (b.views ?? 0), 0);
    return {
      dogCount: dogs.count ?? 0,
      litterCount: litters.count ?? 0,
      listingCount: listings.count ?? 0,
      views: viewsTotal,
      subStatus: (subs.data?.[0]?.status as string | undefined) ?? "none",
    };
  }, [user.id]);

  if (!data) return <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="shimmer" style={{ height: 110 }} />)}</div>;

  return (
    <div>
      {data.subStatus !== "active" && data.subStatus !== "trialing" && (
        <Card style={{ padding: 14, marginBottom: 16, border: `1px solid ${T.gold}55`, background: "rgba(245,200,66,0.08)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontWeight: 700 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><AlertTriangle size={15} /> Your subscription needs attention</span>
              </div>
              <div style={{ color: T.muted, fontSize: 13 }}>Status: <Badge variant="gold">{data.subStatus}</Badge></div>
            </div>
            <BillingButton />
          </div>
        </Card>
      )}
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))" }}>
        <StatCard label="Dogs" value={data.dogCount} icon={<Dog size={22} />} sub="In your kennel" />
        <StatCard label="Litters" value={data.litterCount} icon={<PawPrint size={22} />} sub="Active & planned" />
        <StatCard label="Listings" value={data.listingCount} icon={<ShoppingBag size={22} />} sub="On the marketplace" />
        <StatCard label="Listing views" value={data.views} icon={<Eye size={22} />} accent={T.gold} sub="All-time" />
      </div>
      <Card style={{ padding: 16, marginTop: 16 }}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Quick actions</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/app/breeder-center?tab=dogs&action=new"><Button size="sm"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Plus size={14} /> Add a dog</span></Button></Link>
          <Link href="/app/breeder-center?tab=litters&action=new"><Button size="sm" variant="violet"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Plus size={14} /> Add a litter</span></Button></Link>
          <Link href="/app/breeder-center?tab=listings&action=new"><Button size="sm" variant="gold"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Plus size={14} /> Create listing</span></Button></Link>
          <Link href="/app/breeder-center?tab=inbox"><Button size="sm" variant="ghost"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><InboxIcon size={14} /> Inquiries</span></Button></Link>
        </div>
      </Card>
      <div style={{ marginTop: 16 }}>
        <ReferralProgramCard />
      </div>
    </div>
  );
}

function BillingButton() {
  const openPortal = async () => {
    const res = await fetch("/api/stripe/portal", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.url) window.location.href = data.url;
  };
  return <Button variant="gold" onClick={openPortal}>Manage billing</Button>;
}

function Dogs({ user }: { user: { id: string } }) {
  const params = useSearchParams();
  const { toast, show } = useToast();
  const [adding, setAdding] = useState(params.get("action") === "new");
  const [form, setForm] = useState({
    name: "",
    breed_text: "",
    sex: "female" as "male" | "female",
    breeding_status: "not_available" as DogRow["breeding_status"],
    temperament: "",
    public: true,
    microchipped: false,
  });
  const [mediaUrl, setMediaUrl] = useState("");

  const { data: dogs, loading, refresh } = useQuery<DogRow[]>(
    async (client) =>
      (await client.from("dogs").select("*").eq("owner_id", user.id).is("deleted_at", null).order("created_at", { ascending: false })).data ?? [],
    [user.id],
  );

  const create = async () => {
    if (!form.name.trim()) return show("Dog needs a name.");
    const client = getSupabaseBrowser();
    const { data, error } = await client
      .from("dogs")
      .insert({
        owner_id: user.id,
        name: form.name.trim(),
        breed_text: form.breed_text.trim() || null,
        sex: form.sex,
        breeding_status: form.breeding_status,
        temperament: form.temperament ? form.temperament.split(",").map((s) => s.trim()) : [],
        public: form.public,
        microchipped: form.microchipped,
      })
      .select("id")
      .single();
    if (error) return show(error.message);
    if (mediaUrl) {
      await client.from("dog_media").insert({ dog_id: data!.id, kind: "photo", url: mediaUrl });
    }
    setAdding(false);
    setForm({ name: "", breed_text: "", sex: "female", breeding_status: "not_available", temperament: "", public: true, microchipped: false });
    setMediaUrl("");
    show("Dog added ✓");
    refresh();
  };

  const setStatus = async (dogId: string, status: DogRow["breeding_status"]) => {
    const client = getSupabaseBrowser();
    await client.from("dogs").update({
      breeding_status: status,
      is_stud: status === "available_stud",
      is_breeding_female: status === "available_female",
      updated_at: new Date().toISOString(),
    }).eq("id", dogId).eq("owner_id", user.id);
    refresh();
  };

  return (
    <div>
      {adding && (
        <Card style={{ padding: 18, marginBottom: 16 }}>
          <div style={{ display: "grid", gap: 12 }}>
            <Input placeholder="Dog name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input placeholder="Breed (e.g. French Bulldog) *" value={form.breed_text} onChange={(e) => setForm({ ...form, breed_text: e.target.value })} />
            <div style={{ display: "flex", gap: 8 }}>
              <Field label="Sex"><Input value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value as "male" | "female" })} /></Field>
              <Field label="Temperament (comma separated)"><Input value={form.temperament} onChange={(e) => setForm({ ...form, temperament: e.target.value })} /></Field>
            </div>
            <Field label="Breeding status">
              <select className="select" value={form.breeding_status} onChange={(e) => setForm({ ...form, breeding_status: e.target.value as DogRow["breeding_status"] })}>
                {DOG_BREEDING_STATUSES.map((s) => <option key={s} value={s}>{DOG_BREEDING_STATUS_LABELS[s]}</option>)}
              </select>
            </Field>
            <Input placeholder="Photo URL (optional)" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} />
            <div style={{ display: "flex", gap: 16 }}>
              <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={form.public} onChange={(e) => setForm({ ...form, public: e.target.checked })} /> Public profile
              </label>
              <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={form.microchipped} onChange={(e) => setForm({ ...form, microchipped: e.target.checked })} /> Microchipped
              </label>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <Button variant="cyan" onClick={create}>Save dog</Button>
              <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </div>
        </Card>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <Button size="sm" variant="violet" onClick={() => setAdding(true)}>＋ Add a dog</Button>
      </div>
      {loading && <Spinner size={24} />}
      {!loading && (!dogs || dogs.length === 0) && <EmptyState icon={<Dog size={48} />} title="Your kennel is empty" hint="Add your first dog to appear in Discover." />}
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))" }}>
        {dogs?.map((d) => (
          <Card key={d.id} style={{ padding: 14 }}>
            <div style={{ fontWeight: 700 }}>{d.name} <span style={{ fontSize: 11, color: d.sex === "female" ? T.rose : T.cyan }}>{d.sex === "female" ? "♀" : "♂"}</span></div>
            <div style={{ color: T.muted, fontSize: 12, marginBottom: 8 }}>{d.breed_text ?? "Mixed"}</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
              {DOG_BREEDING_STATUSES.map((s) => (
                <button key={s} onClick={() => setStatus(d.id, s)} style={{
                  fontSize: 11, padding: "4px 10px", borderRadius: 12, cursor: "pointer",
                  border: `1px solid ${d.breeding_status === s ? T.cyan : T.border}`,
                  background: d.breeding_status === s ? "rgba(0,212,255,0.12)" : "transparent",
                  color: d.breeding_status === s ? T.cyan : T.muted,
                }}>
                  {DOG_BREEDING_STATUS_LABELS[s]}
                </button>
              ))}
            </div>
            {d.breeding_fee_cents != null && d.is_stud && <Badge variant="cyan">{formatMoney(d.breeding_fee_cents)}</Badge>}
          </Card>
        ))}
      </div>
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}

function Litters({ user }: { user: { id: string } }) {
  const params = useSearchParams();
  const { toast, show } = useToast();
  const [adding, setAdding] = useState(params.get("action") === "new");
  const [form, setForm] = useState({ breed_text: "", expected_birth_date: "", description: "", base_price: "" });

  const { data: litters, loading, refresh } = useQuery<LitterRow[]>(
    async (client) => (await client.from("litters").select("*").eq("breeder_id", user.id).order("created_at", { ascending: false })).data ?? [],
    [user.id],
  );

  const create = async () => {
    const client = getSupabaseBrowser();
    const { error } = await client.from("litters").insert({
      breeder_id: user.id,
      breed_text: form.breed_text || null,
      expected_birth_date: form.expected_birth_date || null,
      description: form.description || null,
      base_price_cents: form.base_price ? Math.round(parseFloat(form.base_price) * 100) : null,
      status: "planned",
    });
    if (error) return show(error.message);
    setAdding(false);
    setForm({ breed_text: "", expected_birth_date: "", description: "", base_price: "" });
    show("Litter planned ✓");
    refresh();
  };

  return (
    <div>
      {adding && (
        <Card style={{ padding: 18, marginBottom: 16 }}>
          <div style={{ display: "grid", gap: 12 }}>
            <Input placeholder="Breed (e.g. French Bulldog)" value={form.breed_text} onChange={(e) => setForm({ ...form, breed_text: e.target.value })} />
            <Field label="Expected birth date"><Input type="date" value={form.expected_birth_date} onChange={(e) => setForm({ ...form, expected_birth_date: e.target.value })} /></Field>
            <Input placeholder="Base price per puppy (USD)" value={form.base_price} onChange={(e) => setForm({ ...form, base_price: e.target.value })} />
            <Textarea rows={3} placeholder="Notes about this litter…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <div style={{ display: "flex", gap: 10 }}>
              <Button variant="violet" onClick={create}>Save litter</Button>
              <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </div>
        </Card>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <Button size="sm" variant="violet" onClick={() => setAdding(true)}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Plus size={14} /> Plan a litter</span></Button>
      </div>
      {loading && <Spinner size={24} />}
      {!loading && (!litters || litters.length === 0) && <EmptyState icon={<PawPrint size={48} />} title="No litters yet" hint="Plan your next litter and share it with buyers." />}
      {litters?.map((l) => (
        <Card key={l.id} style={{ padding: 14, marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontWeight: 700 }}>{l.breed_text ?? "Litter"} <Badge variant="muted">{l.status}</Badge></div>
              <div style={{ color: T.muted, fontSize: 12 }}>
                {l.expected_birth_date ? `Expected ${new Date(l.expected_birth_date).toLocaleDateString()}` : "Date TBD"}
                {l.base_price_cents != null && ` · from ${formatMoney(l.base_price_cents)}`}
              </div>
            </div>
            <div style={{ fontSize: 12, color: T.muted, display: "flex", gap: 10, alignItems: "center" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Circle size={10} fill="currentColor" /> {l.available_puppies ?? 0} available</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><MapPin size={10} /> {l.reserved_puppies ?? 0}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Check size={10} /> {l.sold_puppies ?? 0}</span>
            </div>
          </div>
        </Card>
      ))}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}

function Listings({ user }: { user: { id: string } }) {
  const params = useSearchParams();
  const { toast, show } = useToast();
  const [adding, setAdding] = useState(params.get("action") === "new");
  const [form, setForm] = useState({ title: "", breed_text: "", price: "", sex: "female" as "male" | "female", description: "", location: "" });
  const [mediaUrl, setMediaUrl] = useState("");
  const [begin3d, setBegin3d] = useState(false);

  const { data: listings, loading, refresh } = useQuery<ListingRow[]>(
    async (client) => (await client.from("marketplace_listings").select("*").eq("breeder_id", user.id).order("created_at", { ascending: false })).data ?? [],
    [user.id],
  );

  const create = async () => {
    if (!form.title.trim() || !form.price) return show("Title and price are required.");
    const client = getSupabaseBrowser();
    const { data, error } = await client
      .from("marketplace_listings")
      .insert({
        breeder_id: user.id,
        title: form.title.trim(),
        breed_text: form.breed_text.trim() || null,
        sex: form.sex,
        price_cents: Math.round(parseFloat(form.price) * 100),
        description: form.description || null,
        location: form.location || null,
        status: "draft",
        currency: "USD",
      })
      .select("id")
      .single();
    if (error) return show(error.message);
    if (mediaUrl) await client.from("listing_media").insert({ listing_id: data!.id, kind: "photo", url: mediaUrl });
    setAdding(false);
    setForm({ title: "", breed_text: "", price: "", sex: "female", description: "", location: "" });
    setMediaUrl("");
    show("Listing draft created ✓");
    refresh();
  };

  const setStatus = async (id: string, status: ListingRow["status"]) => {
    const client = getSupabaseBrowser();
    const patch: Partial<ListingRow> = { status, updated_at: new Date().toISOString() };
    if (status === "published") patch.published_at = new Date().toISOString();
    if (status === "removed") patch.removed_at = new Date().toISOString();
    const { error } = await client.from("marketplace_listings").update(patch).eq("id", id).eq("breeder_id", user.id);
    if (error) show(error.message);
    else show(`Listing ${status} ✓`);
    refresh();
  };

  return (
    <div>
      {adding && (
        <Card style={{ padding: 18, marginBottom: 16 }}>
          <div style={{ display: "grid", gap: 12 }}>
            <Input placeholder="Listing title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <Input placeholder="Breed" value={form.breed_text} onChange={(e) => setForm({ ...form, breed_text: e.target.value })} />
            <div style={{ display: "flex", gap: 12 }}>
              <Field label="Price (USD) *"><Input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
              <Field label="Sex">
                <select className="select" value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value as "male" | "female" })}>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </select>
              </Field>
            </div>
            <Input placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            <Textarea rows={3} placeholder="Health guarantee, what's included, home requirements…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <Input placeholder="Photo URL (optional)" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} />
            <div style={{ display: "flex", gap: 10 }}>
              <Button variant="gold" onClick={create}>Save draft</Button>
              <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </div>
        </Card>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginBottom: 12 }}>
        <Button size="sm" variant="ghost" onClick={() => setBegin3d(true)}>◉ Capture 3D (FlickScan)</Button>
        <Button size="sm" variant="gold" onClick={() => setAdding(true)}>＋ New listing</Button>
      </div>
      {begin3d && <ThreeDModal onClose={() => setBegin3d(false)} />}
      {loading && <Spinner size={24} />}
      {!loading && (!listings || listings.length === 0) && <EmptyState icon={<ShoppingBag size={48} />} title="No listings yet" hint="Create a listing to reach hundreds of buyers." />}
      {listings?.map((l) => (
        <Card key={l.id} style={{ padding: 14, marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontWeight: 700 }}>{l.title} <Badge variant={l.status === "published" ? "green" : "muted"}>{LISTING_STATUS_LABELS[l.status as keyof typeof LISTING_STATUS_LABELS]}</Badge></div>
              <div style={{ color: T.muted, fontSize: 12 }}>{l.breed_text ?? "—"} · {formatMoney(l.price_cents, l.currency)}{l.location ? ` · ${l.location}` : ""}</div>
              {l.has_3d && <div style={{ color: T.cyan, fontSize: 12 }}>◉ 3D model attached</div>}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {l.status !== "published" && <Button size="sm" variant="green" onClick={() => setStatus(l.id, "published")}>Publish</Button>}
              {l.status === "published" && <Button size="sm" variant="ghost" onClick={() => setStatus(l.id, "unavailable")}>Unpublish</Button>}
              {l.status !== "published" && <Button size="sm" variant="ghost" onClick={() => setStatus(l.id, "removed")}>Delete</Button>}
            </div>
          </div>
        </Card>
      ))}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}

function ThreeDModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal open onClose={onClose} maxWidth={440}>
      <div style={{ padding: 8 }}>
        <div style={{ fontSize: 40, marginBottom: 8 }}>◉</div>
        <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>FlickScan 3D™</h3>
        <p style={{ color: T.muted, fontSize: 13, lineHeight: 1.6, marginBottom: 14 }}>
          Walk around your dog once with a supported phone. We&apos;ll reconstruct a 3D model buyers can inspect from every angle.
        </p>
        <p style={{ fontSize: 12, color: T.cyan, marginBottom: 14, display: "flex", alignItems: "center", gap: 6 }}>
          <Smartphone size={14} /> Coming to the BreedHub mobile app for iOS & Android. On the web, upload a captured .glb model:
        </p>
        <Input placeholder="https://…/model.glb" />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="cyan" onClick={onClose}>Contact us</Button>
        </div>
      </div>
    </Modal>
  );
}

function Inbox({ user }: { user: { id: string } }) {
  const { toast, show } = useToast();
  // Both directions. The mobile app already showed inquiries this breeder
  // SENT as well as received, so the website silently hid the outcome of any
  // request the breeder made themselves. RLS (`bi_select_involved`) authorizes
  // both sides, so one query returns the whole picture on every client.
  const { data: inquiries, loading, refresh } = useQuery<Array<InquiryRow & { requester: { display_name: string } | null; dog: { name: string } | null }>>(
    async (client) =>
      ((await client
        .from("breeding_inquiries")
        .select("*, requester:profiles(display_name), dog:dogs(name)")
        .or(`receiving_breeder_id.eq.${user.id},requesting_breeder_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(40)).data as unknown as Array<InquiryRow & { requester: { display_name: string } | null; dog: { name: string } | null }>) ?? [],
    [user.id],
  );

  const respond = async (id: string, status: "accepted" | "declined" | "requested_info") => {
    const client = getSupabaseBrowser();
    const { error } = await client
      .from("breeding_inquiries")
      .update({ status, responded_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("receiving_breeder_id", user.id);
    if (error) show(error.message);
    else {
      show(`Inquiry ${status} ✓`);
      refresh();
    }
  };

  return (
    <div>
      {loading && <Spinner />}
      {!loading && (!inquiries || inquiries.length === 0) && (
        <EmptyState
          icon={<InboxIcon size={48} />}
          title="No breeding inquiries yet"
          hint="When a breeder requests your stud or dam — or you send a request in BreedMatch — it appears here with its status."
        />
      )}
      {inquiries?.map((q) => {
        const incoming = q.receiving_breeder_id === user.id;
        return (
          <Card key={q.id} style={{ padding: 14, marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div style={{ fontWeight: 700 }}>
                {incoming
                  ? `${q.requester?.display_name ?? "A breeder"} wants ${q.dog?.name ?? "your dog"}`
                  : `You asked about ${q.dog?.name ?? "a dog"}`}
              </div>
              <Badge variant="muted">{incoming ? "Received" : "Sent"}</Badge>
            </div>
            <div style={{ color: T.muted, fontSize: 13, marginBottom: 8 }}>{q.message}</div>
            <Badge variant={q.status === "pending" ? "gold" : q.status === "accepted" ? "green" : "muted"}>
              {q.status.replace(/_/g, " ")}
            </Badge>
            {incoming && q.status === "pending" && (
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <Button size="sm" variant="green" onClick={() => respond(q.id, "accepted")}>Accept</Button>
                <Button size="sm" variant="ghost" onClick={() => respond(q.id, "requested_info")}>Ask for info</Button>
                <Button size="sm" variant="danger" onClick={() => respond(q.id, "declined")}>Decline</Button>
              </div>
            )}
            {!incoming && q.responded_at && (
              <div style={{ color: T.muted, fontSize: 12, marginTop: 8 }}>
                Responded {timeAgo(q.responded_at)}
              </div>
            )}
          </Card>
        );
      })}
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}