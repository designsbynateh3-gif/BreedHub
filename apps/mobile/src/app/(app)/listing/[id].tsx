import * as React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Linking, Share, Alert } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { Icon } from "@/lib/icons";
import { Button, Card, EmptyState, Row, Subtitle, Title, Badge } from "@/components/ui";
import { formatMoney, ageFromBirthDate, webBaseUrl } from "@breedhub/shared";
import type { ListingView } from "@/lib/api";

export default function ListingDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const [listing, setListing] = React.useState<ListingView | null>(null);
  const [media, setMedia] = React.useState<Array<{ id: string; url: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    if (!id) return;
    // Fetch the canonical listing by id (works for owner/admin on any status).
    api.fetchListing(String(id)).then((l) => {
      setListing(l);
      setLoading(false);
    });
    const listingId = String(id);
    import("@/lib/supabase").then(({ supabase }) =>
      supabase
        .from("listing_media")
        .select("id,url")
        .eq("listing_id", listingId)
        .order("sort_order")
        .then(({ data }) => setMedia((data as Array<{ id: string; url: string }>) ?? [])),
    );
  }, [id]);

  const handleSave = async () => {
    if (!listing) return;
    setIsSaving(true);
    await api.toggleSave("listing", listing.id);
    setIsSaving(false);
  };

  const handleMessage = async () => {
    if (!listing) return;
    const result = await api.startMessage(listing.breeder_id, `Hi, I'm interested in your listing "${listing.title}"`, "listing", listing.id);
    if (result?.conversationId) {
      router.push(`/chat/${result.conversationId}`);
    }
  };

  const handleShare = async () => {
    if (!listing) return;
    const webUrl = webBaseUrl();
    await Share.share({ message: `${listing.title} – ${formatMoney(listing.price_cents, listing.currency)}\n${webUrl}/listings/${listing.id}` });
  };

  const handleReport = () => {
    if (!listing) return;
    Alert.alert("Report Listing", "This will submit a report to the BreedHub team. Continue?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Report",
        style: "destructive",
        onPress: async () => {
          await api.reportTarget("listing", listing.id, "other", "Reported from mobile");
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: theme.accent, fontSize: 24 }}>Loading...</Text>
      </View>
    );
  }

  if (!listing) {
    return (
      <ScrollView style={{ backgroundColor: theme.bg, flex: 1 }}>
        <EmptyState icon="x" title="Listing not found" hint="This listing may have been removed or expired." />
      </ScrollView>
    );
  }

  const price = formatMoney(listing.price_cents, listing.currency);
  const sexIcon = listing.sex === "female" ? "♀" : listing.sex === "male" ? "♂" : null;
  const statusLabel = listing.status.replace("_", " ").toLowerCase();
  const isPendingSale = ["reserved", "sold"].includes(listing.status);

  return (
    <ScrollView
      style={{ backgroundColor: theme.bg, flex: 1 }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 100 }]}
    >
      <Card style={{ marginBottom: 16, overflow: "hidden", borderRadius: 16 }}>
        <View style={styles.imageContainer}>
          {(media.length > 0 ? media[0].url : listing.thumb) ? (
            <Image source={{ uri: media.length > 0 ? media[0].url : (listing.thumb as string) }} style={styles.fullImage} contentFit="cover" transition={150} />
          ) : (
            <View style={[styles.fullImage, { justifyContent: "center", alignItems: "center" }]}><Icon name="paw-print" size={48} color={theme.muted} /></View>
          )}
          {listing.has_3d && <View style={styles.threeDBadge}><Text style={styles.threeDText}>◉ 3D View Available</Text></View>}
        </View>
        {media.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 8, gap: 8 }}>
            {media.map((m) => (
              <Image key={m.id} source={{ uri: m.url }} style={{ width: 96, height: 72, borderRadius: 8 }} contentFit="cover" transition={120} />
            ))}
          </ScrollView>
        ) : null}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
          <View>
            <Title style={{ fontSize: 22 }}>{listing.title}</Title>
            {listing.breed?.name && <Subtitle>{listing.breed.name}</Subtitle>}
            {listing.breed_text && !listing.breed?.name && <Subtitle>{listing.breed_text}</Subtitle>}
          </View>
          <Badge label={statusLabel} variant={isPendingSale ? "danger" : "gold"} />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
          <Text style={{ fontSize: 26, fontWeight: "800", color: theme.text }}>{price}</Text>
          {sexIcon && <Text style={{ fontSize: 30 }}>{sexIcon}</Text>}
        </View>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <Row style={{ marginBottom: 8 }}>
          <Text style={{ color: theme.muted }}>Available</Text>
          <Text style={{ color: theme.text, fontWeight: "600" }}>{listing.availability ?? "Available now"}</Text>
        </Row>
        <Row style={{ marginBottom: 8 }}>
          <Text style={{ color: theme.muted }}>Location</Text>
          <Text style={{ color: theme.text, fontWeight: "600" }}>{listing.location ?? "Contact breeder"}</Text>
        </Row>
        {listing.age_text && (
          <Row style={{ marginBottom: 8 }}>
            <Text style={{ color: theme.muted }}>Age</Text>
            <Text style={{ color: theme.text, fontWeight: "600" }}>{listing.age_text}</Text>
          </Row>
        )}
        {listing.deposit_required_cents && listing.deposit_required_cents > 0 && (
          <Row style={{ marginBottom: 8 }}>
            <Text style={{ color: theme.muted }}>Deposit</Text>
            <Text style={{ color: theme.text, fontWeight: "600" }}>{formatMoney(listing.deposit_required_cents, listing.currency)}</Text>
          </Row>
        )}
        <Row>
          <Text style={{ color: theme.muted }}>Views</Text>
          <Text style={{ color: theme.text, fontWeight: "600" }}>{listing.views}</Text>
        </Row>
      </Card>

      {listing.description && (
        <Card style={{ marginBottom: 16 }}>
          <Title style={{ marginBottom: 8 }}>Description</Title>
          <Text style={{ color: theme.text }}>{listing.description}</Text>
        </Card>
      )}

      {listing.dog && (
        <Card style={{ marginBottom: 16 }}>
          <Title style={{ marginBottom: 8 }}>Associated Dog</Title>
          <Row>
            {listing.dog.image_url ? (
              <Image source={{ uri: listing.dog.image_url }} style={{ width: 60, height: 60, borderRadius: 30 }} contentFit="cover" />
            ) : (
              <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: theme.surface, justifyContent: "center", alignItems: "center" }}>
                <Icon name="dog" size={24} color={theme.muted} />
              </View>
            )}
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Title style={{ fontSize: 16 }}>{listing.dog.name}</Title>
              <Subtitle>{listing.dog.breed_text ?? listing.dog.sex}</Subtitle>
            </View>
            <Button label="View Dog" variant="ghost" onPress={() => router.push(`/dog/${listing.dog?.id}`)} />
          </Row>
        </Card>
      )}

      <Card style={{ marginBottom: 16 }}>
        <Title style={{ marginBottom: 8 }}>Breeder</Title>
        <Row>
          <View style={styles.avatar}>
            <Text style={{ fontSize: 24, color: theme.text }}>{(listing.breeder?.display_name ?? "?")[0]?.toUpperCase()}</Text>
          </View>
          <View>
            <Title style={{ fontSize: 16 }}>{listing.breeder?.display_name ?? "Unknown"}</Title>
            {listing.breeder?.kennel_name && <Subtitle>{listing.breeder.kennel_name}</Subtitle>}
          </View>
        </Row>
      </Card>

      <View style={styles.actions}>
        <Button label="Save" variant="ghost" onPress={handleSave} loading={isSaving} />
        <Button
          label="Send Inquiry"
          variant="primary"
          onPress={() =>
            router.push(
              `/inquire?breederId=${listing.breeder_id}&listingId=${listing.id}&subject=${encodeURIComponent(
                listing.title,
              )}&breeder=${encodeURIComponent(listing.breeder?.kennel_name ?? listing.breeder?.display_name ?? "")}` as never,
            )
          }
        />
        <Button label="Message Breeder" onPress={handleMessage} variant="ghost" />
        <Button label="Share" variant="ghost" onPress={handleShare} />
        <Button label="Report" variant="danger" onPress={handleReport} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 12 },
  imageContainer: { width: "100%", height: 220, borderRadius: 16, overflow: "hidden", position: "relative" },
  fullImage: { width: "100%", height: "100%" },
  threeDBadge: { position: "absolute", top: 12, right: 12, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  threeDText: { color: "#00D4FF", fontWeight: "700", fontSize: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#1E2D4A", alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16 },
});