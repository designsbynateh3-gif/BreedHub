import * as React from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Image } from "expo-image";
import { Button, Card, Chip, EmptyState, Field, Row, Subtitle, Title, Badge, StatCard, SectionHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import type { IconName } from "@/lib/icons";
import { supabase } from "@/lib/supabase";
import { api } from "@/lib/api";
import { capturePhoto, pickPhoto, pickPhotos, uploadPhoto } from "@/lib/media";
import { formatMoney, DOG_BREEDING_STATUSES, DOG_BREEDING_STATUS_LABELS, LISTING_STATUSES, LISTING_STATUS_LABELS } from "@breedhub/shared";
import type { DogView, ListingView } from "@/lib/api";
import type { ReferralProgram } from "@breedhub/shared";

/**
 * Breeder Center — full breeder operations on mobile: My Dogs (create, edit,
 * breeding status), Litters, Marketplace Listings (create, publish, remove),
 * and Breeding Inquiries. All data is the SAME canonical backend data used by
 * the website and every other BreedHub interface.
 */
export default function BreederCenterScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { user, profile, reload } = useAuth();
  const router = useRouter();
  const [tab, setTab] = React.useState<"dogs" | "litters" | "listings" | "inbox">("dogs");

  if (!user || !profile) return null;

  return (
    <View style={{ backgroundColor: theme.bg, flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + 16, backgroundColor: theme.card, borderBottomColor: theme.border }]}>
        <Title style={{ fontSize: 22 }}>Breeder Center</Title>
        <Subtitle>Your professional command center — the same data as the BreedHub website</Subtitle>
        <ReferralStrip />
        <View style={styles.tabs}>
          {([
            { id: "dogs", label: "Dogs", icon: "dog" },
            { id: "litters", label: "Litters", icon: "paw-print" },
            { id: "listings", label: "Listings", icon: "shopping-bag" },
            { id: "inbox", label: "Inquiries", icon: "inbox" },
          ] as const satisfies ReadonlyArray<{ id: string; label: string; icon: IconName }>).map((t) => (
            <Chip key={t.id} label={t.label} icon={t.icon} active={tab === t.id} onPress={() => setTab(t.id)} />
          ))}
        </View>
      </View>

      {tab === "dogs" && <DogsTab />}
      {tab === "litters" && <LittersTab />}
      {tab === "listings" && <ListingsTab />}
      {tab === "inbox" && <InboxTab />}
    </View>
  );
}

/**
 * The Breeder referral program, summarised in the Breeder Center header.
 *
 * Qualifying referrals and earned free months are computed by the backend; this
 * strip only renders what the server reports. A Breeder earns one free month of
 * Breeder access for every 15 referrals that become an active subscription.
 */
function ReferralStrip() {
  const theme = useTheme();
  const { user } = useAuth();
  const [program, setProgram] = React.useState<ReferralProgram | null>(null);

  React.useEffect(() => {
    if (!user) return;
    let active = true;
    api.fetchReferralProgram(user.id).then((p) => {
      if (active) setProgram(p);
    });
    return () => {
      active = false;
    };
  }, [user]);

  if (!program) return null;

  const inCycle = program.qualifying_referrals % program.threshold;
  const pct = Math.min(100, Math.round((inCycle / program.threshold) * 100));

  return (
    <View style={{ marginBottom: 10 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: "600" }}>
          Referral rewards · {program.qualifying_referrals} qualifying
        </Text>
        <Text style={{ color: theme.muted, fontSize: 11.5 }}>
          {program.free_months_earned > 0 ? `${program.free_months_earned} free month${program.free_months_earned === 1 ? "" : "s"} earned` : `${inCycle}/${program.threshold} to a free month`}
        </Text>
      </Row>
      <View style={[styles.progressTrack, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: theme.gold }]} />
      </View>
    </View>
  );
}

/* ─────────────────────────── DOGS ─────────────────────────── */

function DogsTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();
  const [dogs, setDogs] = React.useState<DogView[]>([]);
  const [adding, setAdding] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", breed_text: "", sex: "female" as "male" | "female", temperament: "", description: "" });
  const [photos, setPhotos] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    if (!user) return;
    api.fetchMyDogs(user.id).then(setDogs);
  }, [user]);

  React.useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    if (!user || !form.name.trim()) return;
    setBusy(true);
    setError(null);
    const res = await api.createDog({
      owner_id: user.id,
      name: form.name.trim(),
      breed_text: form.breed_text.trim() || null,
      sex: form.sex,
      temperament: form.temperament ? form.temperament.split(",").map((s) => s.trim()).filter(Boolean) : [],
      description: form.description.trim() || null,
    });
    if ("error" in res) {
      setBusy(false);
      setError(res.error);
      return;
    }
    // Attach captured photos as canonical dog_media (shared with the website).
    const dogId = res.id;
    for (const url of photos) {
      await supabase.from("dog_media").insert({ dog_id: dogId, kind: "photo", url, uploader_id: user.id });
    }
    setBusy(false);
    setAdding(false);
    setForm({ name: "", breed_text: "", sex: "female", temperament: "", description: "" });
    setPhotos([]);
    load();
  };

  const setStatus = async (dog: DogView, status: string) => {
    const isStud = status === "available_stud";
    const isFemale = status === "available_female";
    await api.updateDog(dog.id, {
      breeding_status: status,
      is_stud: isStud,
      is_breeding_female: isFemale,
      updated_at: new Date().toISOString(),
    });
    load();
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 24 }]}>
      <SectionHeader
        title={`My dogs (${dogs.length})`}
        subtitle="Canonical dog profiles — shared with the website instantly"
        actionLabel="＋ Add dog"
        onAction={() => setAdding(true)}
      />

      {adding && (
        <Card>
          <Field label="Dog name *" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} autoCapitalize="words" />
          <Field label="Breed" value={form.breed_text} onChangeText={(v) => setForm({ ...form, breed_text: v })} placeholder="e.g. French Bulldog" />
          <View style={styles.rowGap}>
            <Chip label="♀ Female" active={form.sex === "female"} onPress={() => setForm({ ...form, sex: "female" })} />
            <Chip label="♂ Male" active={form.sex === "male"} onPress={() => setForm({ ...form, sex: "male" })} />
          </View>
          <Field label="Temperament (comma separated)" value={form.temperament} onChangeText={(v) => setForm({ ...form, temperament: v })} />
          <Field label="Description" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} />
          <Subtitle>Photos — visible instantly on the website and every app</Subtitle>
          <PhotoPickerRow bucket="dog-media" photos={photos} onChange={setPhotos} max={6} />
          {error && <Text style={{ color: theme.danger, marginBottom: 8 }}>{error}</Text>}
          <Row>
            <Button label="Save dog" onPress={create} loading={busy} />
            <Button label="Cancel" onPress={() => setAdding(false)} variant="ghost" />
          </Row>
        </Card>
      )}

      {dogs.length === 0 && <EmptyState icon="dog" title="Your kennel is empty" hint="Add your first dog — it will appear on the website and in Discover immediately." />}

      {dogs.map((d) => (
        <Card key={d.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>
                {d.name} {d.sex === "female" ? "♀" : "♂"}
              </Text>
              <Subtitle>{d.breed_text ?? "Mixed"}</Subtitle>
            </View>
            <Button label="View" variant="ghost" onPress={() => router.push(`/dog/${d.id}`)} />
          </Row>
          <View style={styles.rowGap}>
            {DOG_BREEDING_STATUSES.map((s) => (
              <Chip key={s} label={DOG_BREEDING_STATUS_LABELS[s]} active={d.breeding_status === s} onPress={() => setStatus(d, s)} />
            ))}
          </View>
          <AddPhotoButton dogId={d.id} onDone={load} />
          {d.breeding_fee_cents != null && d.is_stud ? <Badge label={`Stud fee ${formatMoney(d.breeding_fee_cents)}`} variant="accent" /> : null}
        </Card>
      ))}
    </ScrollView>
  );
}

/* ─────────────────────────── LITTERS ─────────────────────────── */

function LittersTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [litters, setLitters] = React.useState<Awaited<ReturnType<typeof api.fetchMyLitters>>>([]);
  const [adding, setAdding] = React.useState(false);
  const [form, setForm] = React.useState({ breed_text: "", expected_birth_date: "", description: "", base_price: "" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    if (!user) return;
    api.fetchMyLitters(user.id).then(setLitters);
  }, [user]);

  React.useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    const cents = form.base_price ? Math.round(parseFloat(form.base_price) * 100) : null;
    const res = await api.createLitter({
      breeder_id: user.id,
      breed_text: form.breed_text.trim() || null,
      expected_birth_date: form.expected_birth_date || null,
      description: form.description.trim() || null,
      base_price_cents: cents != null && !isNaN(cents) ? cents : null,
      status: "planned",
    });
    setBusy(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setAdding(false);
    setForm({ breed_text: "", expected_birth_date: "", description: "", base_price: "" });
    load();
  };

  const bump = async (litterId: string, field: "available_puppies" | "reserved_puppies" | "sold_puppies", delta: number, current: number | null) => {
    await api.updateLitter(litterId, { [field]: Math.max(0, (current ?? 0) + delta) });
    load();
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 24 }]}>
      <SectionHeader
        title={`Litters (${litters.length})`}
        subtitle="Plan litters and keep puppy availability current everywhere"
        actionLabel="＋ Plan litter"
        onAction={() => setAdding(true)}
      />

      {adding && (
        <Card>
          <Field label="Breed" value={form.breed_text} onChangeText={(v) => setForm({ ...form, breed_text: v })} placeholder="e.g. Golden Retriever" />
          <Field label="Expected birth date (YYYY-MM-DD)" value={form.expected_birth_date} onChangeText={(v) => setForm({ ...form, expected_birth_date: v })} />
          <Field label="Base price per puppy (USD)" value={form.base_price} onChangeText={(v) => setForm({ ...form, base_price: v })} keyboardType="decimal-pad" />
          <Field label="Notes" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} />
          {error && <Text style={{ color: theme.danger, marginBottom: 8 }}>{error}</Text>}
          <Row>
            <Button label="Save litter" onPress={create} loading={busy} />
            <Button label="Cancel" onPress={() => setAdding(false)} variant="ghost" />
          </Row>
        </Card>
      )}

      {litters.length === 0 && <EmptyState icon="paw-print" title="No litters yet" hint="Plan your next litter — buyers see availability on the web and in every app." />}

      {litters.map((l) => (
        <Card key={l.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{l.breed_text ?? "Litter"}</Text>
              <Subtitle>
                {l.expected_birth_date ? `Expected ${new Date(l.expected_birth_date).toLocaleDateString()}` : "Date TBD"}
                {l.base_price_cents != null ? ` · from ${formatMoney(l.base_price_cents)}` : ""}
              </Subtitle>
            </View>
            <Badge label={l.status} variant="gold" />
          </Row>
          <View style={[styles.rowGap, { marginTop: 10 }]}>
            {([
              { field: "available_puppies", label: "Available", value: l.available_puppies },
              { field: "reserved_puppies", label: "Reserved", value: l.reserved_puppies },
              { field: "sold_puppies", label: "Sold", value: l.sold_puppies },
            ] as const).map((s) => (
              <View key={s.field} style={styles.counter}>
                <Text style={{ color: theme.muted, fontSize: 12 }}>{s.label}</Text>
                <Row style={{ alignItems: "center", gap: 8 }}>
                  <Button label="−" onPress={() => bump(l.id, s.field, -1, s.value)} variant="ghost" />
                  <Text style={{ color: theme.text, fontWeight: "800", minWidth: 18, textAlign: "center" }}>{String(s.value ?? 0)}</Text>
                  <Button label="＋" onPress={() => bump(l.id, s.field, 1, s.value)} variant="ghost" />
                </Row>
              </View>
            ))}
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

/* ─────────────────────────── LISTINGS ─────────────────────────── */

function ListingsTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();
  const [listings, setListings] = React.useState<ListingView[]>([]);
  const [adding, setAdding] = React.useState(false);
  const [form, setForm] = React.useState({ title: "", breed_text: "", price: "", sex: "female" as "male" | "female", description: "", location: "" });
  const [listingPhotos, setListingPhotos] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    if (!user) return;
    api.fetchMyListings(user.id).then(setListings);
  }, [user]);

  React.useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    if (!user || !form.title.trim() || !form.price) return;
    setBusy(true);
    setError(null);
    const cents = Math.round(parseFloat(form.price) * 100);
    if (isNaN(cents)) {
      setBusy(false);
      setError("Price must be a number.");
      return;
    }
    const res = await api.createListing({
      breeder_id: user.id,
      title: form.title.trim(),
      breed_text: form.breed_text.trim() || null,
      sex: form.sex,
      price_cents: cents,
      description: form.description.trim() || null,
      location: form.location.trim() || null,
      status: "draft",
    });
    if ("error" in res) {
      setBusy(false);
      setError(res.error);
      return;
    }
    // Attach captured photos as canonical listing_media in capture order.
    const listingId = res.id;
    for (let i = 0; i < listingPhotos.length; i++) {
      await supabase.from("listing_media").insert({ listing_id: listingId, kind: "photo", url: listingPhotos[i], sort_order: i });
    }
    setBusy(false);
    setAdding(false);
    setForm({ title: "", breed_text: "", price: "", sex: "female", description: "", location: "" });
    setListingPhotos([]);
    load();
  };

  const setStatus = async (l: ListingView, status: string) => {
    const patch: Record<string, unknown> = { status };
    if (status === "published") patch.published_at = new Date().toISOString();
    if (status === "removed") patch.removed_at = new Date().toISOString();
    const res = await api.updateListing(l.id, patch);
    if (res.error) Alert.alert("Could not update", res.error);
    load();
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 24 }]}>
      <SectionHeader
        title={`My listings (${listings.length})`}
        subtitle="One canonical listing — discoverable from every app and the web"
        actionLabel="＋ New listing"
        onAction={() => setAdding(true)}
      />

      {adding && (
        <Card>
          <Field label="Listing title *" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} autoCapitalize="words" />
          <Field label="Breed" value={form.breed_text} onChangeText={(v) => setForm({ ...form, breed_text: v })} />
          <Field label="Price (USD) *" value={form.price} onChangeText={(v) => setForm({ ...form, price: v })} keyboardType="decimal-pad" />
          <View style={styles.rowGap}>
            <Chip label="♀ Female" active={form.sex === "female"} onPress={() => setForm({ ...form, sex: "female" })} />
            <Chip label="♂ Male" active={form.sex === "male"} onPress={() => setForm({ ...form, sex: "male" })} />
          </View>
          <Field label="Location" value={form.location} onChangeText={(v) => setForm({ ...form, location: v })} />
          <Field label="Description" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} />
          <Subtitle>Photos — buyers see these on every platform</Subtitle>
          <PhotoPickerRow bucket="listing-media" photos={listingPhotos} onChange={setListingPhotos} max={8} />
          {error && <Text style={{ color: theme.danger, marginBottom: 8 }}>{error}</Text>}
          <Row>
            <Button label="Save draft" onPress={create} loading={busy} />
            <Button label="Cancel" onPress={() => setAdding(false)} variant="ghost" />
          </Row>
        </Card>
      )}

      {listings.length === 0 && <EmptyState icon="shopping-bag" title="No listings yet" hint="Create a listing to reach buyers on every platform." />}

      {listings.map((l) => (
        <Card key={l.id}>
          <Row style={{ justifyContent: "space-between" }}>
            {l.thumb ? (
              <Image source={{ uri: l.thumb }} style={{ width: 56, height: 56, borderRadius: 10 }} contentFit="cover" transition={120} />
            ) : null}
            <View style={{ flex: 1, paddingHorizontal: 8 }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{l.title}</Text>
              <Subtitle>
                {l.breed_text ?? "—"} · {formatMoney(l.price_cents, l.currency)} · {l.views} views
              </Subtitle>
            </View>
            <Badge label={LISTING_STATUS_LABELS[l.status as keyof typeof LISTING_STATUS_LABELS] ?? l.status} variant={l.status === "published" ? "green" : l.status === "removed" ? "danger" : "gold"} />
          </Row>
          <Row style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
            <Button label="View" variant="ghost" onPress={() => router.push(`/listing/${l.id}`)} />
            <AddListingPhotoButton listingId={l.id} onDone={load} />
            {l.status !== "published" && <Button label="Publish" variant="primary" onPress={() => setStatus(l, "published")} />}
            {l.status === "published" && <Button label="Unpublish" variant="ghost" onPress={() => setStatus(l, "unavailable")} />}
            {l.status !== "removed" && l.status !== "published" && <Button label="Delete" variant="danger" onPress={() => setStatus(l, "removed")} />}
          </Row>
        </Card>
      ))}
    </ScrollView>
  );
}

/* ─────────────────────────── INQUIRIES ─────────────────────────── */

type InquiryRow = Awaited<ReturnType<typeof api.fetchMyInquiries>>[number] & { receiving_breeder_id?: string };

function InboxTab() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const [inquiries, setInquiries] = React.useState<InquiryRow[]>([]);
  const [dogNames, setDogNames] = React.useState<Record<string, string>>({});
  const [userNames, setUserNames] = React.useState<Record<string, string>>({});

  const load = React.useCallback(() => {
    if (!user) return;
    api.fetchMyInquiries(user.id).then(async (rows) => {
      setInquiries(rows);
      const dogs: Record<string, string> = {};
      const users: Record<string, string> = {};
      for (const q of rows) {
        if (q.requesting_breeder_id && !users[q.requesting_breeder_id]) {
          const u = await api.fetchUser(q.requesting_breeder_id);
          if (u) users[q.requesting_breeder_id] = u.display_name;
        }
        for (const dogId of [q.proposed_dog_id, q.requesting_dog_id]) {
          if (dogId && !dogs[dogId]) {
            const d = await api.fetchDog(dogId);
            if (d) dogs[dogId] = d.name;
          }
        }
      }
      setUserNames(users);
      setDogNames(dogs);
    });
  }, [user]);

  React.useEffect(() => {
    load();
  }, [load]);

  const respond = async (id: string, status: "accepted" | "declined" | "requested_info") => {
    const res = await api.respondToInquiry(id, status);
    if (res.error) Alert.alert("Could not respond", res.error);
    load();
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.tabContent, { paddingBottom: insets.bottom + 24 }]}>
      <Card onPress={() => router.push("/inquiries")}>
        <Row style={{ justifyContent: "space-between" }}>
          <Text style={{ color: theme.text, fontWeight: "700" }}>Buyer inquiries</Text>
          <Badge label="Pipeline" variant="accent" />
        </Row>
        <Subtitle style={{ marginTop: 4 }}>
          Buyers asking about your listings, dogs, and litters — review, approve, reserve, or decline.
        </Subtitle>
      </Card>

      <SectionHeader title="Breeding inquiries" subtitle="Requests about your dogs — respond from anywhere" />
      {inquiries.length === 0 && <EmptyState icon="inbox" title="No inquiries yet" hint="When breeders request your stud or dam, they'll appear here." />}
      {inquiries.map((q) => {
        const incoming = q.receiving_breeder_id !== undefined && q.receiving_breeder_id === user?.id;
        return (
          <Card key={q.id}>
            <Text style={{ color: theme.text, fontWeight: "700" }}>
              {userNames[q.requesting_breeder_id] ?? "A breeder"}
              {q.proposed_dog_id && dogNames[q.proposed_dog_id] ? ` → ${dogNames[q.proposed_dog_id]}` : ""}
            </Text>
            {q.message ? <Text style={{ color: theme.text, marginVertical: 6 }}>{q.message}</Text> : null}
            <Row style={{ justifyContent: "space-between", marginTop: 6 }}>
              <Badge label={q.status} variant={q.status === "pending" ? "gold" : q.status === "accepted" ? "green" : "default"} />
              <Subtitle>{new Date(q.created_at).toLocaleDateString()}</Subtitle>
            </Row>
            {incoming && q.status === "pending" && (
              <Row style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
                <Button label="Accept" variant="primary" onPress={() => respond(q.id, "accepted")} />
                <Button label="Ask for info" variant="ghost" onPress={() => respond(q.id, "requested_info")} />
                <Button label="Decline" variant="danger" onPress={() => respond(q.id, "declined")} />
              </Row>
            )}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: "row", gap: 8, marginTop: 12, flexWrap: "wrap" },
  tabContent: { paddingHorizontal: 16, paddingTop: 16, gap: 4 },
  rowGap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  counter: { flex: 1, minWidth: 100 },
  progressTrack: { height: 6, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", marginTop: 5 },
  progressFill: { height: "100%", borderRadius: 999 },
});

/**
 * PhotoPickerRow — the mobile-first media capture control used by both dog
 * and listing creation. Camera capture and library selection, uploaded
 * straight into the shared BreedHub storage buckets so the website and every
 * other app see the same photos.
 */
export function PhotoPickerRow({
  bucket,
  photos,
  onChange,
  max = 6,
}: {
  bucket: string;
  photos: string[];
  onChange: (urls: string[]) => void;
  max?: number;
}) {
  const theme = useTheme();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const add = async (source: "camera" | "library", multi: boolean) => {
    setError(null);
    setBusy(source === "camera" ? "Camera…" : "Library…");
    try {
      if (source === "camera") {
        const pick = await capturePhoto();
        if (!pick) return;
        const uploaded = await uploadPhoto(bucket, pick);
        onChange([...photos, uploaded.url].slice(0, max));
      } else if (multi) {
        const picks = await pickPhotos(max - photos.length);
        for (const p of picks) {
          const uploaded = await uploadPhoto(bucket, p);
          onChange([...photos, uploaded.url].slice(0, max));
          photos = [...photos, uploaded.url];
        }
      } else {
        const pick = await pickPhoto();
        if (!pick) return;
        const uploaded = await uploadPhoto(bucket, pick);
        onChange([...photos, uploaded.url].slice(0, max));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = (url: string) => {
    onChange(photos.filter((p) => p !== url));
  };

  return (
    <View style={{ marginBottom: 12 }}>
      <Row style={{ flexWrap: "wrap", gap: 8 }}>
        {photos.map((url) => (
          <View key={url} style={pickerStyles.thumbWrap}>
            <Image source={{ uri: url }} style={pickerStyles.thumb} contentFit="cover" transition={120} />
            <Button label="✕" variant="danger" onPress={() => remove(url)} />
          </View>
        ))}
        {photos.length < max && (
          <View style={[pickerStyles.thumbWrap, pickerStyles.addTile]}>
            {busy ? (
              <ActivityIndicator color={theme.accent} />
            ) : (
              <Text style={{ fontSize: 24 }}>＋</Text>
            )}
          </View>
        )}
      </Row>
      {photos.length < max && !busy && (
        <Row style={{ gap: 8, marginTop: 8 }}>
          <Button label="Camera" icon="camera" variant="ghost" onPress={() => add("camera", false)} />
          <Button label="Photos" icon="image" variant="ghost" onPress={() => add("library", photos.length > 0)} />
        </Row>
      )}
      {busy ? <Subtitle>{busy}</Subtitle> : null}
      {error ? <Text style={{ color: theme.danger, marginTop: 4 }}>{error}</Text> : null}
    </View>
  );
}

const pickerStyles = StyleSheet.create({
  thumbWrap: { width: 72, height: 72, borderRadius: 12, overflow: "hidden" },
  thumb: { width: "100%", height: "100%" },
  addTile: { backgroundColor: "rgba(0,212,255,0.08)", borderWidth: 1, borderColor: "rgba(0,212,255,0.35)", alignItems: "center", justifyContent: "center" },
});

/** Quick camera capture that attaches a photo to an existing dog record. */
function AddPhotoButton({ dogId, onDone }: { dogId: string; onDone: () => void }) {
  const { user } = useAuth();
  const [busy, setBusy] = React.useState(false);

  const attach = (source: "camera" | "library") => {
    setBusy(true);
    void (async () => {
      try {
        const pick = source === "camera" ? await capturePhoto() : await pickPhoto();
        if (!pick) return;
        const uploaded = await uploadPhoto("dog-media", pick);
        await supabase.from("dog_media").insert({ dog_id: dogId, kind: "photo", url: uploaded.url, uploader_id: user?.id });
        onDone();
      } catch (e) {
        Alert.alert("Upload failed", (e as Error).message);
      } finally {
        setBusy(false);
      }
    })();
  };

  return <Button label={busy ? "Uploading…" : "Add photo"} variant="ghost" onPress={() => Alert.alert("Add photo", "Capture with the camera or choose from your library?", [
    { text: "Cancel", style: "cancel" },
    { text: "Camera", onPress: () => attach("camera") },
    { text: "Library", onPress: () => attach("library") },
  ])} loading={busy} />;
}

/** Quick capture that appends a photo to an existing listing's media. */
function AddListingPhotoButton({ listingId, onDone }: { listingId: string; onDone: () => void }) {
  const { user } = useAuth();
  const [busy, setBusy] = React.useState(false);

  const attach = (source: "camera" | "library") => {
    setBusy(true);
    void (async () => {
      try {
        const pick = source === "camera" ? await capturePhoto() : await pickPhoto();
        if (!pick) return;
        const uploaded = await uploadPhoto("listing-media", pick);
        const { data: existing } = await supabase
          .from("listing_media")
          .select("sort_order")
          .eq("listing_id", listingId)
          .order("sort_order", { ascending: false })
          .limit(1);
        const nextOrder = ((existing?.[0]?.sort_order as number | undefined) ?? -1) + 1;
        await supabase.from("listing_media").insert({ listing_id: listingId, kind: "photo", url: uploaded.url, sort_order: nextOrder });
        onDone();
      } catch (e) {
        Alert.alert("Upload failed", (e as Error).message);
      } finally {
        setBusy(false);
      }
    })();
  };

  return <Button label={busy ? "Uploading…" : "Photo"} variant="ghost" onPress={() => Alert.alert("Add photo", "Capture with the camera or choose from your library?", [
    { text: "Cancel", style: "cancel" },
    { text: "Camera", onPress: () => attach("camera") },
    { text: "Library", onPress: () => attach("library") },
  ])} loading={busy} />;
}
