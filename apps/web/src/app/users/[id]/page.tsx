"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useParams } from "next/navigation";
import { getSupabaseBrowser, formatMoney, LISTING_STATUS_LABELS, type ListingStatus, ageFromBirthDate } from "@breedhub/shared";
import { T, Badge, Button, Spinner, EmptyState, useToast, ToastBanner } from "@breedhub/ui";
import { MessageCircle, UserPlus, UserMinus, Star, Home, Share2, Dog, PawPrint, ShieldCheck, FlaskConical, Send } from "lucide-react";
import { useAuthUser, useQuery } from "@/lib/hooks";
import ReviewsPanel from "@/components/ReviewsPanel";
import InquiryDialog from "@/components/InquiryDialog";
import type { Database, PublicProfile } from "@breedhub/shared";

type DogRow = Database["public"]["Tables"]["dogs"]["Row"];
type LitterRow = Database["public"]["Tables"]["litters"]["Row"];
type ListingRow = Database["public"]["Tables"]["marketplace_listings"]["Row"];

const BREEDER_ROLES = new Set(["breeder", "ambassador", "admin"]);
const PUBLIC_LITTER_STATUSES = ["planned", "expected", "born", "weaning", "available", "reserved"];

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthUser();
  const { toast, show } = useToast();
  const reviewsRef = useRef<HTMLDivElement>(null);
  const [inquiring, setInquiring] = useState(false);

  // Explicit public columns only — a member profile is public, but `email`,
  // `banned`, and `suspended_until` are not granted to clients.
  const { data: profile, loading } = useQuery<PublicProfile>(
    async (client) =>
      (
        await client
          .from("profiles")
          .select(
            "id, handle, display_name, avatar_url, cover_url, bio, role, location, kennel_name, website, years_breeding, primary_breeds, health_declarations, verification_state, created_at",
          )
          .eq("id", id)
          .single()
      ).data as unknown as PublicProfile,
    [id],
  );

  // Dogs, their cover photos, litters, and live listings — the storefront.
  const { data: dogs } = useQuery<Array<DogRow & { thumb: string | null }>>(async (client) => {
    const rows =
      (await client.from("dogs").select("*").eq("owner_id", id).eq("public", true).is("deleted_at", null).order("created_at", { ascending: false })).data ?? [];
    if (rows.length === 0) return [];
    const { data: media } = await client
      .from("dog_media")
      .select("dog_id,url,sort_order")
      .in("dog_id", rows.map((d) => d.id));
    const thumb = new Map<string, string>();
    for (const m of (media ?? []).slice().sort((a, b) => a.sort_order - b.sort_order)) {
      if (!thumb.has(m.dog_id)) thumb.set(m.dog_id, m.url);
    }
    return rows.map((d) => ({ ...d, thumb: thumb.get(d.id) ?? null }));
  }, [id]);

  const { data: litters } = useQuery<LitterRow[]>(
    async (client) =>
      (await client
        .from("litters")
        .select("*")
        .eq("breeder_id", id)
        .in("status", PUBLIC_LITTER_STATUSES)
        .order("created_at", { ascending: false })).data ?? [],
    [id],
  );

  const { data: listings } = useQuery<ListingRow[]>(
    async (client) =>
      (await client
        .from("marketplace_listings")
        .select("*")
        .eq("breeder_id", id)
        .in("status", ["published", "reserved"])
        .order("published_at", { ascending: false })).data ?? [],
    [id],
  );

  // Real follow state — the button used to always say "Follow" even when the
  // viewer already followed this breeder.
  const { data: following, refresh: refreshFollow } = useQuery<boolean>(
    async (client) => {
      if (!user || user.id === id) return false;
      const { data } = await client
        .from("follows")
        .select("id")
        .eq("follower_id", user.id)
        .eq("following_type", "user")
        .eq("following_id", id);
      return (data ?? []).length > 0;
    },
    [id, user?.id],
  );

  const sendMessage = async () => {
    if (!user) return show("Sign in to message members.");
    if (id === user.id) return show("That's you!");
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipientId: id, text: `Hi ${profile?.display_name ?? ""}!`, contextType: "general" }),
    });
    const data = await res.json();
    if (res.ok) window.location.href = `/app/messages?id=${data.conversationId}`;
    else show(data.error ?? "Could not start a conversation.");
  };

  const toggleFollow = async () => {
    if (!user) return show("Sign in to follow members.");
    if (id === user.id) return;
    const client = getSupabaseBrowser();
    if (following) {
      await client.from("follows").delete().eq("follower_id", user.id).eq("following_type", "user").eq("following_id", id);
      show("Unfollowed");
    } else {
      await client.from("follows").insert({ follower_id: user.id, following_type: "user", following_id: id });
      show("Following — you'll see their updates in your feed.");
    }
    refreshFollow();
  };

  const share = async () => {
    const url = `${window.location.origin}/users/${id}`;
    try {
      if (navigator.share) await navigator.share({ title: profile?.display_name ?? "BreedHub", url });
      else {
        await navigator.clipboard.writeText(url);
        show("Profile link copied");
      }
    } catch {
      show("Profile link copied");
    }
  };

  if (loading || !profile) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: 80 }}>
        <Spinner size={32} />
      </div>
    );
  }

  const isBreeder = BREEDER_ROLES.has(profile.role);
  const verified = profile.verification_state === "verified";

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "24px 16px" }}>
      <Link href="/app/discover" style={{ color: T.cyan, fontSize: 13 }}>
        ← Back to Discover
      </Link>

      {/* Storefront header */}
      <div
        className="card"
        style={{
          marginTop: 12,
          marginBottom: 20,
          overflow: "hidden",
          backgroundImage: profile.cover_url
            ? `linear-gradient(180deg, rgba(0,0,0,0.15), rgba(0,0,0,0.75)), url(${profile.cover_url})`
            : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div style={{ padding: 20, display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div
            style={{
              width: 88,
              height: 88,
              borderRadius: 20,
              overflow: "hidden",
              background: T.surface,
              border: `2px solid ${T.border}`,
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {profile.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatar_url} alt={profile.display_name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <PawPrint size={34} color={T.muted} />
            )}
          </div>

          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h1 className="font-display" style={{ fontSize: 28, fontWeight: 800 }}>{profile.display_name}</h1>
              {isBreeder && <Badge variant="green">Breeder</Badge>}
              {verified && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <ShieldCheck size={14} color={T.cyan} />
                  <Badge variant="cyan">Identity verified</Badge>
                </span>
              )}
            </div>
            <div style={{ color: T.muted, fontSize: 13, marginTop: 4 }}>
              @{profile.handle}
              {profile.location ? ` · ${profile.location}` : ""}
            </div>
            {(profile.kennel_name || profile.years_breeding != null || (profile.primary_breeds ?? []).length > 0) && (
              <div style={{ marginTop: 10, display: "flex", gap: 14, flexWrap: "wrap", fontSize: 13, color: T.muted }}>
                {profile.kennel_name && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Home size={13} /> {profile.kennel_name}
                  </span>
                )}
                {profile.years_breeding != null && <span>{profile.years_breeding} years breeding</span>}
                {(profile.primary_breeds ?? []).length > 0 && <span>Breeds: {profile.primary_breeds!.join(", ")}</span>}
                {profile.website && (
                  <a href={profile.website} target="_blank" rel="noopener noreferrer" style={{ color: T.cyan }}>
                    Website
                  </a>
                )}
              </div>
            )}
            {profile.bio && (
              <p style={{ fontSize: 14, lineHeight: 1.7, color: T.text, marginTop: 12, opacity: 0.85 }}>{profile.bio}</p>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 24, flexWrap: "wrap" }}>
        <Button variant="cyan" onClick={sendMessage}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <MessageCircle size={15} /> Message
          </span>
        </Button>
        {user?.id !== id && isBreeder && (
          <Button variant="gold" onClick={() => (user ? setInquiring(true) : show("Sign in to send an inquiry."))}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Send size={15} /> Send inquiry
            </span>
          </Button>
        )}
        {user?.id !== id && (
          <Button variant="ghost" onClick={toggleFollow}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {following ? <UserMinus size={15} /> : <UserPlus size={15} />}
              {following ? "Following" : "Follow"}
            </span>
          </Button>
        )}
        <Button variant="ghost" onClick={share}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Share2 size={15} /> Share
          </span>
        </Button>
        <Button variant="ghost" onClick={() => reviewsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Star size={15} /> Reviews
          </span>
        </Button>
      </div>

      <InquiryDialog
        open={inquiring}
        onClose={() => setInquiring(false)}
        breederId={id}
        breederName={profile.kennel_name ?? profile.display_name}
        subjectLabel={profile.kennel_name ?? profile.display_name}
        defaultMessage={`Hi! I'd like to learn more about your program and what you have coming up.`}
      />

      {/* Health & testing — clearly labelled as the breeder's OWN declaration.
          BreedHub verification is a separate, admin-confirmed state above. */}
      {(profile.health_declarations ?? []).length > 0 && (
        <div className="card" style={{ padding: 16, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 15, marginBottom: 6 }}>
            <FlaskConical size={15} /> Health testing &amp; registration
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {profile.health_declarations!.map((d) => (
              <Badge key={d} variant="muted">{d}</Badge>
            ))}
          </div>
          <p style={{ color: T.muted, fontSize: 12, lineHeight: 1.6 }}>
            Supplied by the breeder about their own program. This is a self-reported claim, not a
            BreedHub verification. Always ask to see original test results and registrations before
            committing to a purchase or breeding arrangement.
          </p>
        </div>
      )}

      {/* Available litters */}
      {(litters ?? []).length > 0 && (
        <>
          <h2 className="font-display" style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>
            Litters
          </h2>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", marginBottom: 26 }}>
            {(litters ?? []).map((l) => (
              <div key={l.id} className="card" style={{ padding: 12 }}>
                <Badge variant="muted">{l.status.replace(/_/g, " ")}</Badge>
                <div style={{ fontWeight: 700, marginTop: 6 }}>{l.breed_text ?? "Litter"}</div>
                <div style={{ color: T.muted, fontSize: 12.5, marginTop: 4 }}>
                  {l.actual_birth_date
                    ? `Born ${new Date(l.actual_birth_date).toLocaleDateString()}`
                    : l.expected_birth_date
                      ? `Expected ${new Date(l.expected_birth_date).toLocaleDateString()}`
                      : "Date not provided"}
                </div>
                {l.available_puppies != null && (
                  <div style={{ color: T.green, fontSize: 12.5 }}>
                    {l.available_puppies} available
                    {l.reserved_puppies ? ` · ${l.reserved_puppies} reserved` : ""}
                  </div>
                )}
                {l.base_price_cents != null && (
                  <div style={{ color: T.gold, fontSize: 12.5, fontWeight: 600 }}>
                    from {formatMoney(l.base_price_cents)}
                  </div>
                )}
                <div style={{ marginTop: 10 }}>
                  <Button variant="ghost" onClick={sendMessage}>Ask about this litter</Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Published listings */}
      {(listings ?? []).length > 0 && (
        <>
          <h2 className="font-display" style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>
            Available now
          </h2>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", marginBottom: 26 }}>
            {(listings ?? []).map((l) => (
              <Link key={l.id} href={`/listings/${l.id}`} style={{ textDecoration: "none", color: "inherit" }}>
                <div className="card hover-lift" style={{ padding: 12, height: "100%" }}>
                  <div style={{ fontSize: 11, color: T.muted }}>{LISTING_STATUS_LABELS[l.status as ListingStatus]}</div>
                  <div style={{ fontWeight: 700, marginTop: 2 }}>{l.title}</div>
                  <div style={{ color: T.muted, fontSize: 12.5 }}>{l.breed_text ?? "Mixed"}</div>
                  <div style={{ color: T.gold, fontWeight: 700, marginTop: 4 }}>{formatMoney(l.price_cents, l.currency)}</div>
                  {l.location && <div style={{ color: T.muted, fontSize: 12 }}>{l.location}</div>}
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {/* Dogs */}
      <h2 className="font-display" style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>
        Dogs from {profile.display_name}
      </h2>
      {!dogs || dogs.length === 0 ? (
        <EmptyState
          icon={<Dog size={40} />}
          title="No public dogs yet"
          hint="This member hasn't added dogs to the public directory."
        />
      ) : (
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", marginBottom: 26 }}>
          {dogs.map((d) => (
            <Link key={d.id} href={`/dogs/${d.id}`} style={{ textDecoration: "none", color: "inherit" }}>
              <div className="card hover-lift" style={{ padding: 10 }}>
                <div style={{ width: "100%", aspectRatio: "1/1", borderRadius: 10, overflow: "hidden", background: T.surface, marginBottom: 8 }}>
                  {d.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.thumb} alt={d.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <PawPrint size={28} opacity={0.4} />
                    </div>
                  )}
                </div>
                <div style={{ fontWeight: 700 }}>
                  {d.name}{" "}
                  <span style={{ fontSize: 11, color: d.sex === "female" ? T.rose : T.cyan }}>
                    {d.sex === "female" ? "♀" : "♂"}
                  </span>
                </div>
                <div style={{ color: T.muted, fontSize: 12 }}>
                  {d.breed_text ?? "Mixed"}
                  {d.birth_date ? ` · ${ageFromBirthDate(d.birth_date)}` : ""}
                </div>
                {/* `health_verified` is the owner's own flag, so it is labelled as
                    supplied information rather than BreedHub verification. */}
                {d.health_verified && <Badge variant="muted">Health info provided</Badge>}
              </div>
            </Link>
          ))}
        </div>
      )}

      <div ref={reviewsRef}>
        <ReviewsPanel subjectId={id} />
      </div>
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}
