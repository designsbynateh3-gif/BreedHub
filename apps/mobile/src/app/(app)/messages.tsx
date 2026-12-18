import { useFocusEffect, useRouter } from "expo-router";
import * as React from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, Card, CountBadge, EmptyState, Row, Subtitle, Title } from "@/components/ui";
import { Icon } from "@/lib/icons";
import { api, type ConversationListView } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

function relative(iso?: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString();
}

/**
 * The unified inbox. Participants, unread counts, and thread context all come
 * from the same backend rows the website reads, so a message read here is read
 * on the web too.
 */
export default function MessagesScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const [convs, setConvs] = React.useState<ConversationListView[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const load = React.useCallback(async () => {
    const rows = await api.fetchConversations();
    setConvs(rows);
    setLoading(false);
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      if (!user) return;
      void load();
    }, [user, load]),
  );

  React.useEffect(() => {
    if (!user) return;
    // A new message anywhere in the inbox re-sorts and re-badges the list.
    const channel = supabase
      .channel("mobile-inbox")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, load]);

  const totalUnread = convs.reduce((sum, c) => sum + c.unread, 0);

  return (
    <FlatList
      style={{ backgroundColor: theme.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      data={convs}
      keyExtractor={(c) => c.id}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={theme.accent}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      ListHeaderComponent={
        <View style={{ marginBottom: 8 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Title>Messages</Title>
            <CountBadge count={totalUnread} />
          </Row>
          <Subtitle>One inbox across the website and every BreedHub app.</Subtitle>
        </View>
      }
      renderItem={({ item }) => (
        <Card onPress={() => router.push(`/chat/${item.id}`)}>
          <Row style={{ alignItems: "flex-start" }}>
            <Avatar name={item.other?.display_name} url={item.other?.avatar_url} size={42} />
            <View style={{ flex: 1, paddingLeft: 10 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Text
                  style={{ color: theme.text, fontWeight: item.unread > 0 ? "800" : "700", fontSize: 15 }}
                  numberOfLines={1}
                >
                  {item.other?.display_name ?? "Member"}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 11 }}>{relative(item.last_message_at)}</Text>
              </Row>
              <Row style={{ justifyContent: "space-between", marginTop: 2 }}>
                <Text
                  style={{ color: item.unread > 0 ? theme.text : theme.muted, fontSize: 13, flex: 1 }}
                  numberOfLines={1}
                >
                  {item.last_message}
                </Text>
                <CountBadge count={item.unread} />
              </Row>
              {item.context_label ? (
                <Row style={{ gap: 4, marginTop: 4 }}>
                  <Icon name={item.context_type === "listing" ? "shopping-bag" : "paw-print"} size={11} color={theme.muted} />
                  <Text style={{ color: theme.muted, fontSize: 11 }} numberOfLines={1}>
                    {item.context_label}
                  </Text>
                </Row>
              ) : null}
            </View>
          </Row>
        </Card>
      )}
      ListEmptyComponent={
        loading ? (
          <Subtitle style={{ padding: 24 }}>Loading conversations…</Subtitle>
        ) : (
          <EmptyState
            icon="message-circle"
            title="No conversations yet"
            hint="Message a breeder from a listing, a dog profile, or their page — it all lands here."
          />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 80, gap: 4 },
});
