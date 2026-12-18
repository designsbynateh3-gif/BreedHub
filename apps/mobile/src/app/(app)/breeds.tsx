import * as React from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Card, Chip, EmptyState, Row, Subtitle, Title } from "@/components/ui";
import { useTheme } from "@/lib/theme";
import { api } from "@/lib/api";

type Breed = {
  id: string;
  name: string;
  group: string | null;
  description: string | null;
  size: string | null;
  energy_level: string | null;
  temperament: string[] | null;
};

/** Breeds — the canonical breed directory, identical to the website's. */
export default function BreedsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [breeds, setBreeds] = React.useState<Breed[]>([]);
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    const { supabase } = require("@/lib/supabase") as typeof import("@/lib/supabase");
    supabase
      .from("breeds")
      .select("id,name,group,description,size,energy_level,temperament")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setBreeds((data as Breed[]) ?? []));
  }, []);

  const filtered = breeds.filter((b) => !search || b.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <View style={{ backgroundColor: theme.bg, flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
        <Title style={{ fontSize: 22 }}>Breeds</Title>
        <Subtitle>The BreedHub breed directory</Subtitle>
        <View style={styles.searchRow}>
          <TextInput
            placeholder="Search breeds…"
            placeholderTextColor={theme.muted}
            value={search}
            onChangeText={setSearch}
            style={[styles.search, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
          />
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(b) => b.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        renderItem={({ item }) => (
          <Card onPress={() => router.push({ pathname: "/marketplace", params: { breed: item.name } })}>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{item.name}</Text>
                <Subtitle>{item.size ?? "—"} · {item.energy_level ?? "—"} energy</Subtitle>
                {item.description ? <Text style={{ color: theme.muted, fontSize: 12, marginTop: 4 }} numberOfLines={2}>{item.description}</Text> : null}
              </View>
              {item.group ? <Chip label={item.group} /> : null}
            </Row>
          </Card>
        )}
        ListEmptyComponent={<EmptyState icon="dna" title="No breeds found" />}
      />
    </View>
  );
}

const { TextInput } = require("react-native") as typeof import("react-native");

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 12 },
  searchRow: { marginTop: 10 },
  search: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  list: { paddingHorizontal: 20, paddingTop: 8, gap: 6 },
});
