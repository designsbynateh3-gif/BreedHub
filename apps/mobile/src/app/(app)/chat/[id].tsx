import { useLocalSearchParams, useRouter } from "expo-router";
import * as React from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, Button, Subtitle } from "@/components/ui";
import { Icon } from "@/lib/icons";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

interface Message {
  id: string;
  text?: string | null;
  sender_id: string;
  created_at: string;
  status?: string | null;
}

interface Peer {
  display_name: string | null;
  avatar_url: string | null;
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [peer, setPeer] = React.useState<Peer | null>(null);
  const [contextLabel, setContextLabel] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadThread = React.useCallback(
    async (conversationId: string) => {
      const { data, error: err } = await supabase
        .from("messages")
        .select("id, text, sender_id, created_at, status")
        .eq("conversation_id", conversationId)
        .eq("hidden", false)
        .order("created_at", { ascending: true })
        .limit(500);
      if (err) {
        setError("Could not load this conversation.");
        setLoading(false);
        return;
      }
      setMessages((data as Message[]) ?? []);
      setLoading(false);
    },
    [],
  );

  // Who am I talking to, and what is this thread about? Both are read from the
  // same canonical rows the website uses.
  React.useEffect(() => {
    if (!id || !user) return;
    let cancelled = false;
    (async () => {
      const { data: parts } = await supabase
        .from("conversation_participants")
        .select("user_id, profile:profiles(display_name, avatar_url)")
        .eq("conversation_id", id)
        .neq("user_id", user.id)
        .limit(1);
      const row = (parts ?? [])[0] as any;
      if (!cancelled && row?.profile) setPeer(row.profile);

      const { data: conv } = await supabase
        .from("conversations")
        .select("context_type, context_id")
        .eq("id", id)
        .maybeSingle();
      if (!cancelled && conv?.context_id) {
        if (conv.context_type === "listing") {
          const { data: listing } = await supabase
            .from("marketplace_listings")
            .select("title")
            .eq("id", conv.context_id)
            .maybeSingle();
          if (listing?.title) setContextLabel(listing.title);
        } else if (conv.context_type === "dog") {
          const { data: dog } = await supabase
            .from("dogs")
            .select("name")
            .eq("id", conv.context_id)
            .maybeSingle();
          if (dog?.name) setContextLabel(dog.name);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, user]);

  React.useEffect(() => {
    if (!id || !user) return;
    void loadThread(id);

    const channel = supabase
      .channel(`chat-${id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` },
        (payload) => {
          const incoming = payload.new as Message;
          const mine = incoming.sender_id === user.id;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            // Drop the optimistic echo this insert replaces.
            const withoutEcho = prev.filter(
              (m) =>
                !(
                  m.id.startsWith("pending-") &&
                  m.sender_id === incoming.sender_id &&
                  m.text === incoming.text
                ),
            );
            return [...withoutEcho, incoming];
          });
          // Reading live: keep the badge and read receipt current.
          if (!mine) void api.markConversationRead(String(id));
        },
      )
      .subscribe();

    // Opening the thread clears unread server-side, so web and mobile agree.
    void api.markConversationRead(String(id));

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, user, loadThread]);

  const send = async () => {
    const text = draft.trim();
    if (!text || !user || !id) return;
    setSending(true);
    setError(null);
    // Optimistic echo so the message appears instantly; the row id is replaced
    // when the realtime subscription delivers the authoritative row.
    const optimistic: Message = {
      id: `pending-${Date.now()}`,
      text,
      sender_id: user.id,
      created_at: new Date().toISOString(),
      status: "sent",
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    try {
      const { error: err } = await supabase.from("messages").insert({
        conversation_id: String(id),
        sender_id: user.id,
        text,
        status: "sent",
      });
      if (err) throw new Error(err.message);
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setDraft(text);
      setError((e as Error).message || "Could not send that message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 12,
          paddingBottom: 10,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.border,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        }}
      >
        <Pressable onPress={() => router.back()} accessibilityLabel="Back" style={{ padding: 6 }}>
          <Icon name="arrow-left" size={18} color={theme.muted} />
        </Pressable>
        <Avatar name={peer?.display_name} url={peer?.avatar_url} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }} numberOfLines={1}>
            {peer?.display_name ?? "Member"}
          </Text>
          {contextLabel ? (
            <Text style={{ color: theme.muted, fontSize: 11.5 }} numberOfLines={1}>
              About {contextLabel}
            </Text>
          ) : null}
        </View>
      </View>

      <FlatList
        style={styles.flex}
        contentContainerStyle={styles.list}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => {
          const mine = item.sender_id === user?.id;
          return (
            <View
              style={[
                styles.bubble,
                mine ? styles.mine : styles.theirs,
                { backgroundColor: mine ? theme.accent : theme.card, borderColor: theme.border },
              ]}
            >
              <Text style={{ color: mine ? "#FFFFFF" : theme.text }}>{item.text}</Text>
              <Text style={{ color: mine ? "rgba(255,255,255,0.75)" : theme.muted, fontSize: 10, marginTop: 3 }}>
                {clock(item.created_at)}
                {mine && item.status === "read" ? " · Read" : ""}
              </Text>
            </View>
          );
        }}
        ListEmptyComponent={
          loading ? null : (
            <Subtitle style={{ textAlign: "center", marginTop: 40 }}>
              No messages yet — say hello.
            </Subtitle>
          )
        }
      />

      {error ? <Subtitle style={{ color: theme.danger, paddingHorizontal: 16 }}>{error}</Subtitle> : null}

      <View
        style={[
          styles.composer,
          { backgroundColor: theme.card, borderTopColor: theme.border, paddingBottom: insets.bottom + 8 },
        ]}
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Message…"
          placeholderTextColor={theme.muted}
          multiline
          style={[styles.input, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
        />
        <Button label="Send" onPress={send} loading={sending} disabled={!draft.trim()} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 8 },
  bubble: {
    maxWidth: "78%",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: StyleSheet.hairlineWidth,
  },
  mine: { alignSelf: "flex-end" },
  theirs: { alignSelf: "flex-start" },
  composer: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: 15 },
});
