import * as React from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { Button, Card, Chip, EmptyState, Row, Subtitle, Title, Badge } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { api } from "@/lib/api";
import { formatMoney } from "@breedhub/shared";

type Candidate = Awaited<ReturnType<typeof api.fetchBreedMatchCandidates>>[number];

/**
 * BreedMatch — structured breeding candidates from canonical breeding_profiles.
 * Requires the Breeder entitlement (checked against the backend entitlement in
 * auth; the tab is simply not offered to buyers).
 */
export default function BreedMatchScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { hasBreeder } = useAuth();
  const [candidates, setCandidates] = React.useState<Candidate[]>([]);
  const [sex, setSex] = React.useState<"any" | "male" | "female">("any");
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!hasBreeder) {
      setLoading(false);
      return;
    }
    api
      .fetchBreedMatchCandidates({ sex: sex === "any" ? null : sex })
      .then((rows) => {
        setCandidates(rows);
        setLoading(false);
      });
  }, [sex, hasBreeder]);

  const inquire = async (c: Candidate) => {
    Alert.alert("Breeding inquiry", `Send a breeding inquiry about ${c.dog_name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send",
        style: "default",
        onPress: async () => {
          const { supabase } = await import("@/lib/supabase");
          const { data: session } = await supabase.auth.getSession();
          const me = session.session?.user?.id;
          if (!me) return;
          await supabase.from("breeding_inquiries").insert({
            requesting_breeder_id: me,
            receiving_breeder_id: c.owner_id,
            proposed_dog_id: c.dog_id,
            message: `Hi — I'd like to discuss breeding with ${c.dog_name}.`,
            availability: c.availability,
            proposed_fee_cents: c.breeding_fee_cents ?? null,
            status: "pending",
          });
          const conv = await api.startMessage(
            c.owner_id,
            `Hi — I sent a breeding inquiry about ${c.dog_name}.`,
            "breeding_inquiry",
            c.dog_id,
          );
          if (conv?.conversationId) router.push(`/chat/${conv.conversationId}`);
        },
      },
    ]);
  };

  if (!hasBreeder) {
    return (
      <View style={{ backgroundColor: theme.bg, flex: 1, paddingTop: insets.top + 16 }}>
        <EmptyState icon="heart-handshake" title="BreedMatch is for breeders" hint="Upgrade to a Breeder subscription on the website to participate." />
      </View>
    );
  }

  return (
    <View style={{ backgroundColor: theme.bg, flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
        <Title style={{ fontSize: 22 }}>BreedMatch</Title>
        <Subtitle>Responsible breeding connections</Subtitle>
        <View style={styles.chips}>
          <Chip label="All" active={sex === "any"} onPress={() => setSex("any")} />
          <Chip label="Studs ♂" active={sex === "male"} onPress={() => setSex("male")} />
          <Chip label="Females ♀" active={sex === "female"} onPress={() => setSex("female")} />
        </View>
      </View>

      <FlatList
        data={candidates}
        keyExtractor={(c) => c.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        renderItem={({ item }) => (
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{item.dog_name}</Text>
                <Subtitle>{item.owner_name ?? "Breeder"}{item.location ? ` · ${item.location}` : ""}</Subtitle>
                <Row style={{ gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                  <Badge label={item.availability.replace(/_/g, " ")} variant={item.availability === "available" ? "green" : "gold"} />
                  {item.breeding_fee_cents ? <Badge label={formatMoney(item.breeding_fee_cents)} variant="accent" /> : null}
                  {item.is_stud ? <Badge label="Stud" variant="accent" /> : null}
                  {item.is_female_available ? <Badge label="Breeding female" variant="violet" /> : null}
                </Row>
              </View>
            </Row>
            <Row style={{ marginTop: 10, gap: 8 }}>
              <Button label="View dog" variant="ghost" onPress={() => router.push(`/dog/${item.dog_id}`)} />
              <Button label="Send inquiry" onPress={() => inquire(item)} />
            </Row>
          </Card>
        )}
        ListEmptyComponent={loading ? <Subtitle style={styles.empty}>Loading candidates…</Subtitle> : <EmptyState icon="heart-handshake" title="No candidates yet" hint="Breeders with active breeding profiles will appear here." />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 8 },
  chips: { flexDirection: "row", gap: 8, marginTop: 8 },
  list: { paddingHorizontal: 20, paddingTop: 8, gap: 6 },
  empty: { padding: 24 },
});
