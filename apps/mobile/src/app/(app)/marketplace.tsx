import * as React from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { useTheme } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { Icon } from "@/lib/icons";
import { Button, Chip, Card, EmptyState, Row, Subtitle, Title, Badge } from "@/components/ui";
import { formatMoney } from "@breedhub/shared";
import type { BreedRef, ListingView } from "@/lib/api";

export function useQuery<T>(fetchFn: () => Promise<T>, deps: any[]): { data: T | undefined; loading: boolean; refetch: () => void } {
  const [data, setData] = React.useState<T>();
  const [loading, setLoading] = React.useState(true);
  const [depsKey, setDepsKey] = React.useState(0);

  React.useEffect(() => {
    setLoading(true);
    fetchFn().then((result) => {
      setData(result);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey, ...deps]);

  return { data, loading, refetch: () => setDepsKey((d) => d + 1) };
}

export default function MarketplaceScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ breed?: string }>();
  const { user } = useAuth();

  const [sex, setSex] = React.useState<"any" | "male" | "female">("any");
  const [breedId, setBreedId] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");

  // Deep link support: /marketplace?breed=French%20Bulldog
  React.useEffect(() => {
    if (params.breed) setSearch(String(params.breed));
  }, [params.breed]);

  const { data: breeds, refetch: refetchBreeds } = useQuery(api.fetchBreeds, []);
  const { data: listings, loading } = useQuery(
    () => api.fetchPublishedListings({ breedId, sex: sex === "any" ? null : sex, search: search || null }),
    [breedId, sex, search]
  );

  const handleContact = async (breederId: string, title: string, listingId: string) => {
    const result = await api.startMessage(breederId, `Hi, I'm interested in your listing "${title}"`, "listing", listingId);
    if (result?.conversationId) {
      router.push(`/chat/${result.conversationId}`);
    }
  };

  const renderItem = ({ item }: { item: ListingView }) => {
    const has3d = item.has_3d;
    const price = formatMoney(item.price_cents, item.currency);
    const sexIcon = item.sex === "female" ? "♀" : item.sex === "male" ? "♂" : null;
    const statusLabel = item.status.replace("_", " ").toLowerCase();
    const isPendingSale = ["reserved", "sold"].includes(item.status);
    return (
      <Card style={styles.listingCard} onPress={() => router.push(`/listing/${item.id}`)}>
          <View style={[styles.imagePlaceholder, { justifyContent: "center", alignItems: "center" }]}>
            {item.thumb ? (
              <Image source={{ uri: item.thumb }} style={{ width: "100%", height: "100%", borderRadius: 12 }} contentFit="cover" transition={150} />
            ) : (
              <Icon name="paw-print" size={32} color={theme.muted} />
            )}
            {has3d && (
              <View style={{ position: "absolute", top: 8, right: 8, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
                <Text style={{ fontSize: 11, color: theme.accent, fontWeight: "600" }}>3D</Text>
              </View>
            )}
          </View>
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Title style={{ fontSize: 16, fontWeight: "700" }}>{item.title}</Title>
              <Badge label={statusLabel} variant={isPendingSale ? "danger" : "gold"} />
            </View>
            <Subtitle>{item.breed?.name ?? item.breed_text ?? "Unknown breed"}</Subtitle>
            <Subtitle style={{ color: theme.muted }}>{item.location ?? "Location on request"}</Subtitle>
            <Subtitle>{item.breeder?.display_name ?? "Unknown breeder"}</Subtitle>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontWeight: "700", fontSize: 16, color: theme.text }}>{price}</Text>
              {sexIcon && <Text style={{ fontSize: 18 }}>{sexIcon}</Text>}
            </View>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              <Button label="Save" variant="ghost" onPress={() => api.toggleSave("listing", item.id)} />
              <Button label="Message" variant="ghost" onPress={() => handleContact(item.breeder_id, item.title, item.id)} />
            </View>
          </View>
        </Card>
    );
  };

  return (
    <View style={{ backgroundColor: theme.bg, flex: 1 }}>
      <View style={[styles.header, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
        <Title style={{ fontSize: 20, fontWeight: "800" }}>Marketplace</Title>
        <Subtitle>Browse available puppies and adult dogs from responsible breeders</Subtitle>
      </View>

      <FlatList
        style={{ paddingHorizontal: 16, paddingTop: 12 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        data={listings ?? []}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={
          <View style={{ marginBottom: 12 }}>
            <Row style={{ gap: 8, marginBottom: 8 }}>
              <Chip label="All" active={sex === "any"} onPress={() => setSex("any")} />
              <Chip label="Males" active={sex === "male"} onPress={() => setSex("male")} />
              <Chip label="Females" active={sex === "female"} onPress={() => setSex("female")} />
            </Row>
            <FlatList
              data={breeds ?? []}
              keyExtractor={(b) => b.id}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ gap: 8 }}
              contentContainerStyle={{ gap: 8 }}
              renderItem={({ item }) => (
                <Chip
                  label={item.name}
                  active={breedId === item.id}
                  onPress={() => setBreedId(breedId === item.id ? null : item.id)}
                />
              )}
            />
          </View>
        }
        ListEmptyComponent={loading ? null : <EmptyState icon="paw-print" title="No listings match" hint="Try adjusting your filters or check back soon." />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  listingCard: { flexDirection: "row", overflow: "hidden", borderRadius: 16 },
  imagePlaceholder: { width: 100, height: 140, borderRadius: 16 },
});