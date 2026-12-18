import { useRouter } from "expo-router";
import * as React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, RoleBadge, Row, Subtitle, Title, StatCard, Badge, SectionHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import { api } from "@/lib/api";
import { Icon } from "@/lib/icons";
import { visibleTabs, sectionRoute } from "@/lib/nav";
import { formatMoney, timeAgo } from "@breedhub/shared";
import type { ListingView } from "@/lib/api";

/**
 * Home — the per-role BreedHub dashboard. Every interface shows the complete
 * platform: this screen prioritizes what matters for the signed-in role while
 * keeping one-tap access to everything else.
 */
export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { profile, role, hasBreeder, hasAmbassador, isAdmin } = useAuth();

  const [breeds, setBreeds] = React.useState<Array<{ id: string; name: string }>>([]);
  const [dogCount, setDogCount] = React.useState<number | null>(null);
  const [litterCount, setLitterCount] = React.useState<number | null>(null);
  const [listingCount, setListingCount] = React.useState<number | null>(null);
  const [subStatus, setSubStatus] = React.useState<string | null>(null);
  const [codes, setCodes] = React.useState<Array<{ code: string; kind: string }>>([]);
  const [unreadAlerts, setUnreadAlerts] = React.useState<number | null>(null);
  const [featuredListings, setFeaturedListings] = React.useState<ListingView[]>([]);
  const [forYou, setForYou] = React.useState<Array<{ id: string; name: string; breed_text: string | null }>>([]);
  const interestKey = (profile?.interests ?? []).join(",");
  const [recentPosts, setRecentPosts] = React.useState<Array<{ id: string; text: string; created_at: string; author?: { display_name?: string; handle?: string } }>>([]);

  React.useEffect(() => {
    supabase.from("breeds").select("id, name").order("name", { ascending: true }).limit(8).then(({ data }) => {
      if (data) setBreeds(data);
    });
    if (hasBreeder && profile?.id) {
      supabase.from("dogs").select("id", { count: "exact", head: true }).eq("owner_id", profile.id).is("deleted_at", null).then(({ count }) => setDogCount(count));
      supabase.from("litters").select("id", { count: "exact", head: true }).eq("breeder_id", profile.id).then(({ count }) => setLitterCount(count));
      supabase.from("marketplace_listings").select("id", { count: "exact", head: true }).eq("breeder_id", profile.id).then(({ count }) => setListingCount(count));
      api.fetchMySubscription(profile.id).then((s) => setSubStatus(s?.status ?? null));
    }
    // Admins hold full access, so their referral codes (created server-side for
    // every account) are surfaced here too, not only for ambassadors.
    if ((hasAmbassador || isAdmin) && profile?.id) {
      supabase.from("referral_codes").select("code, kind").eq("user_id", profile.id).then(({ data }) => setCodes((data as Array<{ code: string; kind: string }>) ?? []));
    }
    if (profile?.id) {
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("read", false).then(({ count }) => setUnreadAlerts(count));
    }
    api.fetchPublishedListings({}).then((listings) => setFeaturedListings(listings.slice(0, 3)));

    // "For you" — dogs matching the breeds this account said it cares about
    // (set at onboarding or in Settings, the same column the website reads).
    const interests = (profile?.interests ?? []).filter(Boolean);
    if (interests.length > 0) {
      const filter = interests
        .slice(0, 8)
        .map((i) => i.replace(/[,()\\%_"']/g, " ").trim())
        .filter(Boolean)
        .map((i) => `breed_text.ilike.%${i}%`)
        .join(",");
      if (filter) {
        supabase
          .from("dogs")
          .select("id,name,breed_text")
          .eq("public", true)
          .is("deleted_at", null)
          .or(filter)
          .limit(6)
          .then(({ data }) => setForYou((data as typeof forYou) ?? []));
      }
    } else {
      setForYou([]);
    }
    supabase.from("posts").select("id,text,created_at,author:profiles!posts_author_id_fkey(display_name,handle)").order("created_at", { ascending: false }).limit(3).then(({ data }) => setRecentPosts((data as any) ?? []));
  }, [hasBreeder, hasAmbassador, isAdmin, profile?.id, interestKey]);

  const name = profile?.display_name || "there";
  // Every section except Home itself — Home is the only screen guaranteed to be
  // on both the tab bar and this grid, so nothing can become unreachable when a
  // variant's primary tabs are capped.
  const overflowTabs = visibleTabs({ hasBreeder, hasAmbassador, hasAdmin: isAdmin }, 40).filter(
    (t) => t.id !== "home",
  );

  return (
    <ScrollView style={{ backgroundColor: theme.bg }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
      <Row style={styles.headerRow}>
        <View style={styles.flex}>
          <Title>Welcome, {name}</Title>
          <Subtitle>@{profile?.handle || "…"} · one account everywhere</Subtitle>
        </View>
        <RoleBadge role={role} />
      </Row>

      {/* Alerts */}
      <Row style={styles.quickRow}>
        <Button label={`Alerts${unreadAlerts ? ` (${unreadAlerts})` : ""}`} icon="bell" variant="ghost" onPress={() => router.push("/notifications")} />
        <Button label="Saved" icon="bookmark" variant="ghost" onPress={() => router.push("/saved")} />
        <Button label="Settings" icon="settings" variant="ghost" onPress={() => router.push("/settings")} />
      </Row>

      {isAdmin && (
        <Card onPress={() => router.push("/admin")}>
          <Badge label="Admin Center" variant="violet" />
          <Subtitle style={{ marginTop: 6 }}>Users, moderation, reports, subscriptions, referrals, and audit — tap to open.</Subtitle>
        </Card>
      )}

      {(hasAmbassador || isAdmin) && (
        <Card onPress={() => router.push("/ambassador")}>
          <Badge label="Referral program" variant="gold" />
          {codes.length > 0 ? (
            <Row style={{ flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {codes.map((c) => (
                <Row key={c.code} style={{ gap: 4 }}>
                  <Icon name={c.kind === "promo" ? "gift" : "megaphone"} size={14} color={theme.muted} />
                  <Text style={{ color: theme.text }}>{c.code}</Text>
                </Row>
              ))}
            </Row>
          ) : (
            <Subtitle style={{ marginTop: 6 }}>Referral links, QR codes, commissions, and payouts.</Subtitle>
          )}
        </Card>
      )}

      {hasBreeder && (
        <Card>
          <Badge label="Breeder snapshot" variant="violet" />
          <Row style={{ marginVertical: 10, gap: 8 }}>
            <StatCard label="Dogs" value={dogCount ?? "…"} icon="dog" />
            <StatCard label="Litters" value={litterCount ?? "…"} icon="paw-print" />
            <StatCard label="Listings" value={listingCount ?? "…"} icon="shopping-bag" />
          </Row>
          <Row style={{ justifyContent: "space-between" }}>
            <Text style={{ color: theme.muted }}>Subscription</Text>
            <Text style={{ color: subStatus === "active" || subStatus === "trialing" ? theme.green : theme.danger, fontWeight: "700" }}>
              {subStatus ? subStatus.replace(/_/g, " ") : "none"}
            </Text>
          </Row>
          <Button label="Open Breeder Center" onPress={() => router.push("/breeder")} variant="ghost" />
        </Card>
      )}

      {/* All platform sections — overflow navigation for the rest of BreedHub */}
      <SectionHeader title="Explore BreedHub" subtitle="Everything your account can access" />
      <View style={styles.sectionGrid}>
        {overflowTabs.map((t) => (
          <Card key={t.id} style={styles.sectionCard} onPress={() => router.push(sectionRoute(t.id) as never)}>
            <Icon name={t.icon} size={22} color={theme.accent} />
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13, marginTop: 4 }}>{t.label}</Text>
          </Card>
        ))}
      </View>

      {forYou.length > 0 && (
        <Card>
          <Badge label="For you" variant="accent" />
          <Subtitle style={{ marginTop: 6, marginBottom: 8 }}>
            Dogs matching the breeds you follow
          </Subtitle>
          {forYou.map((d) => (
            <Card
              key={d.id}
              style={{ padding: 10, marginBottom: 6 }}
              onPress={() => router.push(`/dog/${d.id}`)}
            >
              <Text style={{ color: theme.text, fontWeight: "700" }}>{d.name}</Text>
              <Subtitle>{d.breed_text ?? "—"}</Subtitle>
            </Card>
          ))}
          <Button label="Personalize further" variant="ghost" onPress={() => router.push("/onboarding")} />
        </Card>
      )}

      <Card>
        <Title style={{ marginBottom: 8 }}>Featured listings</Title>
        {featuredListings.length === 0 ? (
          <Subtitle>No listings available yet.</Subtitle>
        ) : (
          featuredListings.map((listing) => (
            <Card key={listing.id} style={{ marginBottom: 8, padding: 12 }} onPress={() => router.push(`/listing/${listing.id}`)}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{listing.title}</Text>
              <Subtitle>{listing.breed?.name ?? listing.breed_text ?? "—"} · {formatMoney(listing.price_cents, listing.currency)}</Subtitle>
            </Card>
          ))
        )}
        <Button label="Browse Marketplace" onPress={() => router.push("/marketplace")} variant="ghost" />
      </Card>

      <Card>
        <Title style={{ marginBottom: 8 }}>Community</Title>
        {recentPosts.length === 0 ? (
          <Subtitle>Feed is warming up…</Subtitle>
        ) : (
          recentPosts.map((post) => (
            <View key={post.id} style={{ paddingVertical: 6, borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth }}>
              <Text style={{ color: theme.text, fontWeight: "600" }}>{post.author?.display_name ?? "Someone"}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{timeAgo(post.created_at)}</Text>
              <Text style={{ color: theme.text, marginTop: 4 }} numberOfLines={2}>{post.text}</Text>
            </View>
          ))
        )}
        <Button label="Open Discover" onPress={() => router.push("/discover")} variant="ghost" />
      </Card>

      <Card>
        <Title style={{ marginBottom: 8 }}>Browse breeds</Title>
        <View style={styles.breedWrap}>
          {breeds.map((b) => (
            <Card key={b.id} style={styles.breedChip} onPress={() => router.push("/breeds")}>
              <Text style={{ color: theme.text, fontSize: 12 }}>{b.name}</Text>
            </Card>
          ))}
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 80, gap: 10 },
  headerRow: { justifyContent: "space-between", marginBottom: 14 },
  flex: { flex: 1 },
  quickRow: { flexWrap: "wrap", gap: 8, marginBottom: 2 },
  sectionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sectionCard: { width: "31%", minWidth: 100, alignItems: "center", paddingVertical: 14, marginBottom: 0 },
  breedWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  breedChip: { paddingHorizontal: 10, paddingVertical: 6, marginBottom: 0 },
});
