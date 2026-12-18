import * as React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Card, EmptyState, Row, Subtitle, Title, Button } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import { timeAgo } from "@breedhub/shared";

type SavedRow = { id: string; target_type: string; target_id: string; created_at: string };
type Resolved = SavedRow & { title: string; subtitle: string; route: string | null; image: string | null };

/**
 * Saved — the user's collections (dogs, listings, breeders, posts, breeds).
 * Saved items are canonical backend rows, so a save on the website appears
 * here and vice versa.
 */
export default function SavedScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const [items, setItems] = React.useState<Resolved[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!user) return;
    (async () => {
      const { data: saved } = await supabase
        .from("saved_items")
        .select("id,target_type,target_id,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      const rows = (saved as SavedRow[]) ?? [];

      const resolved: Resolved[] = [];
      for (const r of rows) {
        let title = r.target_id.slice(0, 8);
        let subtitle = r.target_type;
        let route: string | null = null;
        let image: string | null = null;
        if (r.target_type === "listing") {
          const { data } = await supabase.from("marketplace_listings").select("id,title,breed_text,price_cents,currency").eq("id", r.target_id).maybeSingle();
          if (data) {
            title = data.title;
            subtitle = `${data.breed_text ?? "Listing"}`;
            route = `/listing/${data.id}`;
          }
        } else if (r.target_type === "dog") {
          const { data } = await supabase.from("dogs").select("id,name,breed_text,public").eq("id", r.target_id).maybeSingle();
          if (data) {
            title = data.name;
            subtitle = data.breed_text ?? "Dog";
            route = `/dog/${data.id}`;
          }
        } else if (r.target_type === "breeder" || r.target_type === "user") {
          const { data } = await supabase.from("profiles").select("id,display_name,kennel_name,handle").eq("id", r.target_id).maybeSingle();
          if (data) {
            title = data.display_name;
            subtitle = data.kennel_name ?? `@${data.handle}`;
            route = `/user/${data.id}`;
          }
        } else if (r.target_type === "post") {
          const { data } = await supabase.from("posts").select("id,text,created_at").eq("id", r.target_id).maybeSingle();
          if (data) {
            title = data.text?.slice(0, 60) ?? "Post";
            subtitle = `Post · ${timeAgo(data.created_at)}`;
            route = "/discover";
          }
        } else if (r.target_type === "breed") {
          const { data } = await supabase.from("breeds").select("id,name,group").eq("id", r.target_id).maybeSingle();
          if (data) {
            title = data.name;
            subtitle = data.group ?? "Breed";
            route = "/breeds";
          }
        }
        resolved.push({ ...r, title, subtitle, route, image });
      }
      setItems(resolved);
      setLoading(false);
    })();
  }, [user]);

  const unsave = async (item: Resolved) => {
    await supabase.from("saved_items").delete().eq("id", item.id);
    setItems((prev) => prev.filter((i) => i.id !== item.id));
  };

  return (
    <ScrollView style={{ backgroundColor: theme.bg, flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}>
      <Title style={{ fontSize: 22 }}>Saved</Title>
      <Subtitle>Your collections — synchronized with the website</Subtitle>
      {loading && <Subtitle>Loading…</Subtitle>}
      {!loading && items.length === 0 && (
        <EmptyState icon="bookmark" title="Nothing saved yet" hint="Save dogs, listings, and breeders from Discover and the Marketplace." />
      )}
      {items.map((item) => (
        <Card key={item.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{item.title}</Text>
              <Subtitle>{item.subtitle} · saved {timeAgo(item.created_at)}</Subtitle>
            </View>
          </Row>
          <Row style={{ marginTop: 8, gap: 8 }}>
            {item.route && <Button label="Open" variant="ghost" onPress={() => router.push(item.route as never)} />}
            <Button label="Remove" variant="danger" onPress={() => unsave(item)} />
          </Row>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 6 },
});
