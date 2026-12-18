import * as React from "react";
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Avatar, Badge, Button, Card, Chip, EmptyState, Row, Subtitle, Title } from "@/components/ui";
import { api, type MarketplaceInquiryView } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { BREEDER_SETTABLE_INQUIRY_STATUSES, MARKETPLACE_INQUIRY_STATUS_LABELS } from "@breedhub/shared";
import type { MarketplaceInquiryStatus } from "@breedhub/shared";

type Variant = "default" | "accent" | "danger" | "gold" | "violet" | "green";
const STATUS_VARIANT: Record<MarketplaceInquiryStatus, Variant> = {
  new: "gold",
  reviewing: "violet",
  contacted: "accent",
  approved: "green",
  declined: "danger",
  reserved: "accent",
  completed: "default",
  withdrawn: "default",
};

function relative(iso?: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

/**
 * Inquiries — the buyer's tracker and, for breeders, the same pipeline the
 * Breeder Center shows on the website. One backend, one set of statuses.
 */
export default function InquiriesScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, hasBreeder } = useAuth();
  const [view, setView] = React.useState<"sent" | "received">("sent");
  const [sent, setSent] = React.useState<MarketplaceInquiryView[]>([]);
  const [received, setReceived] = React.useState<MarketplaceInquiryView[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [noteFor, setNoteFor] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const [mine, theirs] = await Promise.all([
      api.fetchSentMarketplaceInquiries(),
      hasBreeder ? api.fetchIncomingMarketplaceInquiries() : Promise.resolve([]),
    ]);
    setSent(mine);
    setReceived(theirs);
    setLoading(false);
  }, [hasBreeder]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const withdraw = async (id: string) => {
    setBusyId(id);
    const { error } = await api.updateMarketplaceInquiry(id, { status: "withdrawn" });
    setBusyId(null);
    if (error) return;
    void load();
  };

  const setStatus = async (id: string, status: MarketplaceInquiryStatus) => {
    setBusyId(id);
    const { error } = await api.updateMarketplaceInquiry(id, { status });
    setBusyId(null);
    if (error) return;
    void load();
  };

  const saveNote = async (id: string) => {
    setBusyId(id);
    const { error } = await api.updateMarketplaceInquiry(id, {
      breeder_note: (notes[id] ?? "").trim() || null,
    });
    setBusyId(null);
    if (error) return;
    setNoteFor(null);
    void load();
  };

  const data = view === "sent" ? sent : received;
  const needsAction = received.filter((i) => ["new", "reviewing", "contacted"].includes(i.status)).length;

  const header = (
    <View style={{ marginBottom: 10 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Title>Inquiries</Title>
        {view === "received" && needsAction > 0 ? <Badge label={`${needsAction} to reply`} variant="gold" /> : null}
      </Row>
      <Subtitle>
        {view === "sent"
          ? "Track what you sent and where it stands."
          : "Buyers asking about your dogs, litters, and listings."}
      </Subtitle>
      <Row style={{ gap: 8, marginTop: 10 }}>
        <Chip label="Sent" active={view === "sent"} onPress={() => setView("sent")} />
        {hasBreeder ? (
          <Chip label="Received" active={view === "received"} onPress={() => setView("received")} />
        ) : null}
      </Row>
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: theme.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      data={data}
      keyExtractor={(i) => i.id}
      ListHeaderComponent={header}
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
      renderItem={({ item }) => {
        const status = item.status;
        const canWithdraw = ["new", "reviewing", "contacted"].includes(status);
        const noteValue = notes[item.id] ?? item.breeder_note ?? "";
        return (
          <Card>
            <Row style={{ alignItems: "flex-start" }}>
              <Avatar name={item.counterpart?.display_name} url={item.counterpart?.avatar_url} size={40} />
              <View style={{ flex: 1, paddingLeft: 10 }}>
                <Row style={{ justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15, flex: 1 }} numberOfLines={1}>
                    {item.counterpart?.kennel_name ?? item.counterpart?.display_name ?? "Member"}
                  </Text>
                  <Badge label={MARKETPLACE_INQUIRY_STATUS_LABELS[status] ?? status} variant={STATUS_VARIANT[status]} />
                </Row>
                <Subtitle>
                  {item.subject_label} · {relative(item.created_at)}
                </Subtitle>
              </View>
            </Row>

            <Text style={{ color: theme.text, marginTop: 10, lineHeight: 20 }}>{item.message}</Text>

            {item.breeder_note ? (
              <View style={[styles.note, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={{ color: theme.accent, fontSize: 11, fontWeight: "700" }}>BREEDER NOTE</Text>
                <Text style={{ color: theme.text, marginTop: 2 }}>{item.breeder_note}</Text>
              </View>
            ) : null}

            {view === "received" ? (
              <>
                <Subtitle style={{ marginTop: 10, marginBottom: 6 }}>Move this inquiry along</Subtitle>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {BREEDER_SETTABLE_INQUIRY_STATUSES.map((s) => (
                    <Chip
                      key={s}
                      label={MARKETPLACE_INQUIRY_STATUS_LABELS[s]}
                      active={status === s}
                      onPress={() => void setStatus(item.id, s)}
                    />
                  ))}
                </ScrollView>

                {noteFor === item.id ? (
                  <View style={{ marginTop: 10 }}>
                    <TextInput
                      value={noteValue}
                      onChangeText={(v) => setNotes((n) => ({ ...n, [item.id]: v }))}
                      placeholder="Note the buyer will see (pickup windows, next steps)…"
                      placeholderTextColor={theme.muted}
                      multiline
                      style={[styles.input, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
                    />
                    <Row style={{ marginTop: 8, gap: 8 }}>
                      <Button label="Save note" onPress={() => void saveNote(item.id)} loading={busyId === item.id} />
                      <Button label="Cancel" variant="ghost" onPress={() => setNoteFor(null)} />
                    </Row>
                  </View>
                ) : (
                  <Row style={{ marginTop: 10, gap: 8, flexWrap: "wrap" }}>
                    {item.conversation_id ? (
                      <Button label="Reply" onPress={() => router.push(`/chat/${item.conversation_id}`)} />
                    ) : null}
                    <Button
                      label={item.breeder_note ? "Edit note" : "Add note"}
                      variant="ghost"
                      onPress={() => setNoteFor(item.id)}
                    />
                  </Row>
                )}
              </>
            ) : (
              <Row style={{ marginTop: 10, gap: 8, flexWrap: "wrap" }}>
                {item.conversation_id ? (
                  <Button label="Message" onPress={() => router.push(`/chat/${item.conversation_id}`)} />
                ) : null}
                {item.subject_href ? (
                  <Button label="View" variant="ghost" onPress={() => router.push(item.subject_href as never)} />
                ) : null}
                {canWithdraw ? (
                  <Button
                    label="Withdraw"
                    variant="ghost"
                    onPress={() => void withdraw(item.id)}
                    loading={busyId === item.id}
                  />
                ) : null}
              </Row>
            )}
          </Card>
        );
      }}
      ListEmptyComponent={
        loading ? (
          <Subtitle style={{ padding: 24 }}>Loading inquiries…</Subtitle>
        ) : (
          <EmptyState
            icon="inbox"
            title={view === "sent" ? "No inquiries yet" : "No buyer inquiries yet"}
            hint={
              view === "sent"
                ? "Send an inquiry from a listing, a dog profile, or a breeder's page and track it here."
                : "Publish a listing or make a dog available and buyer inquiries will arrive here."
            }
          />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 80, gap: 4 },
  note: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, padding: 10, marginTop: 10 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, minHeight: 64 },
});
