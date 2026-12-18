import * as React from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Button, Card, EmptyState, Row, Subtitle, Title, Badge } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { Icon } from "@/lib/icons";
import { useTheme } from "@/lib/theme";
import { api } from "@/lib/api";
import { timeAgo } from "@breedhub/shared";
import type { DogView } from "@/lib/api";

/**
 * User/Breeder profile — the same public profiles viewable on the web.
 * Follows, saves, and messages created here are the same backend records.
 */
export default function UserProfileScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [profile, setProfile] = React.useState<Awaited<ReturnType<typeof api.fetchUser>>>(null);
  const [dogs, setDogs] = React.useState<DogView[]>([]);
  const [following, setFollowing] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!id) return;
    (async () => {
      const p = await api.fetchUser(id);
      setProfile(p);
      if (p) {
        api.fetchUserDogs(id).then(setDogs);
        const { supabase } = await import("@/lib/supabase");
        const { data: session } = await supabase.auth.getSession();
        const me = session.session?.user?.id;
        if (me) {
          const { data: f } = await supabase.from("follows").select("id").eq("follower_id", me).eq("following_type", "user").eq("following_id", id).maybeSingle();
          setFollowing(!!f);
          const { data: s } = await supabase.from("saved_items").select("id").eq("user_id", me).eq("target_type", "breeder").eq("target_id", id).maybeSingle();
          setSaved(!!s);
        }
      }
      setLoading(false);
    })();
  }, [id]);

  const toggleFollow = async () => {
    if (!id) return;
    await api.toggleFollowUser(id);
    setFollowing((v) => !v);
  };

  const toggleSave = async () => {
    if (!id) return;
    const now = await api.toggleSave("breeder", id);
    setSaved(now);
  };

  const message = async () => {
    if (!profile) return;
    const res = await api.startMessage(profile.id, `Hi ${profile.display_name}!`);
    if (res?.conversationId) router.push(`/chat/${res.conversationId}`);
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
        <Subtitle>Loading profile…</Subtitle>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={{ backgroundColor: theme.bg, flex: 1, paddingTop: insets.top + 16 }}>
        <EmptyState icon="x" title="User not found" />
      </View>
    );
  }

  const isMe = user?.id === profile.id;

  return (
    <ScrollView style={{ backgroundColor: theme.bg, flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}>
      <Row style={{ alignItems: "flex-start" }}>
        <View style={[styles.avatar, { backgroundColor: theme.surface }]}>
          <Text style={{ fontSize: 26, color: theme.text, fontWeight: "800" }}>{profile.display_name[0]?.toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Title style={{ fontSize: 20 }}>{profile.display_name}</Title>
          <Subtitle>@{profile.handle}{profile.kennel_name ? ` · ${profile.kennel_name}` : ""}</Subtitle>
          <Row style={{ gap: 6, marginTop: 6 }}>
            <Badge label={profile.role} variant={profile.role === "admin" ? "violet" : profile.role === "ambassador" ? "gold" : profile.role === "breeder" ? "green" : "default"} />
          </Row>
        </View>
      </Row>

      {profile.bio ? <Text style={{ color: theme.text, marginTop: 12, lineHeight: 20 }}>{profile.bio}</Text> : null}

      {!isMe && (
        <Row style={{ marginTop: 14, flexWrap: "wrap", gap: 8 }}>
          <Button label={following ? "✓ Following" : "＋ Follow"} variant={following ? "ghost" : "primary"} onPress={toggleFollow} />
          <Button label={saved ? "Saved" : "Save"} icon="bookmark" variant="ghost" onPress={toggleSave} />
          <Button label="Message" icon="message-circle" variant="ghost" onPress={message} />
          {profile.role !== "buyer" && (
            <Button
              label="Inquire"
              icon="send"
              onPress={() =>
                router.push(
                  `/inquire?breederId=${profile.id}&subject=${encodeURIComponent(
                    profile.kennel_name ?? profile.display_name,
                  )}&breeder=${encodeURIComponent(profile.display_name)}` as never,
                )
              }
            />
          )}
        </Row>
      )}

      <ReviewsSection subjectId={profile.id} isMe={isMe} />

      <Card style={{ marginTop: 16 }}>
        <Title style={{ fontSize: 16, marginBottom: 6 }}>Dogs ({dogs.length})</Title>
        {dogs.length === 0 ? (
          <Subtitle>No public dogs yet.</Subtitle>
        ) : (
          dogs.map((d) => (
            <Card key={d.id} style={{ marginBottom: 8, padding: 12 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: "700" }}>
                    {d.name} {d.sex === "female" ? "♀" : "♂"}
                  </Text>
                  <Subtitle>{d.breed_text ?? "Mixed"}</Subtitle>
                </View>
                <Button label="View" variant="ghost" onPress={() => router.push(`/dog/${d.id}`)} />
              </Row>
            </Card>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

/**
 * Reviews for a member.
 *
 * Every rule that matters lives in the database: one review per reviewer per
 * subject, no self-reviews, `verified_interaction` computed server-side from
 * real BreedHub activity, status frozen for non-admins, and no delete path for
 * either party — so a Breeder cannot remove a negative review they dislike.
 */
function ReviewsSection({ subjectId, isMe }: { subjectId: string; isMe: boolean }) {
  const theme = useTheme();
  const { user } = useAuth();
  const [reviews, setReviews] = React.useState<Awaited<ReturnType<typeof api.fetchReviews>>>([]);
  const [reputation, setReputation] = React.useState<{ count: number; average: number } | null>(null);
  const [rating, setRating] = React.useState(5);
  const [text, setText] = React.useState("");
  const [formOpen, setFormOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const [r, rep] = await Promise.all([api.fetchReviews(subjectId), api.fetchReputation(subjectId)]);
    setReviews(r);
    setReputation(rep);
  }, [subjectId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const mine = reviews.find((r) => r.author_id === user?.id) ?? null;

  const save = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.saveReview(subjectId, rating, text.trim());
      if (res.error) {
        setError(res.error);
        return;
      }
      setFormOpen(false);
      setText("");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const startEdit = () => {
    setRating(mine?.rating ?? 5);
    setText(mine?.text ?? "");
    setFormOpen(true);
  };

  const count = reputation?.count ?? 0;
  const average = reputation?.average ?? 0;
  const inRange = Array.from({ length: 5 }, (_, i) => i + 1);

  return (
    <Card style={{ marginTop: 16 }}>
      <Row style={{ justifyContent: "space-between", alignItems: "center" }}>
        <Row style={{ gap: 8, alignItems: "center" }}>
          <Icon name="star" size={18} color={theme.gold} />
          <Text style={{ color: theme.text, fontWeight: "800", fontSize: 18 }}>
            {count > 0 ? Number(average).toFixed(1) : "—"}
          </Text>
          <Subtitle>{count === 0 ? "No reviews yet" : `${count} review${count === 1 ? "" : "s"}`}</Subtitle>
        </Row>
        {!isMe && !!user && (
          <Button label={mine ? "Edit review" : "Write review"} variant={mine ? "ghost" : "gold"} onPress={startEdit} />
        )}
      </Row>

      {isMe && <Subtitle style={{ marginTop: 6 }}>You cannot review yourself.</Subtitle>}

      {formOpen && (
        <View style={[styles.reviewForm, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Row style={{ gap: 6, marginBottom: 8 }}>
            {inRange.map((r) => (
              <Text
                key={r}
                onPress={() => setRating(r)}
                style={{ fontSize: 22, color: r <= rating ? theme.gold : theme.muted }}
              >
                ★
              </Text>
            ))}
          </Row>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            placeholder="Share your experience — communication, health testing, how the puppies were raised…"
            placeholderTextColor={theme.muted}
            style={[styles.reviewInput, { color: theme.text, borderColor: theme.border }]}
          />
          {error ? <Text style={{ color: theme.danger, fontSize: 12, marginTop: 6 }}>{error}</Text> : null}
          <Row style={{ gap: 8, marginTop: 10 }}>
            <Button label={mine ? "Save changes" : "Post review"} onPress={save} loading={busy} disabled={!text.trim()} />
            <Button label="Cancel" variant="ghost" onPress={() => setFormOpen(false)} />
          </Row>
        </View>
      )}

      {reviews.length === 0 && <Subtitle style={{ marginTop: 10 }}>No reviews yet.</Subtitle>}

      {reviews.map((r) => (
        <View key={r.id} style={[styles.reviewRow, { borderTopColor: theme.border }]}>
          <Row style={{ justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13 }}>
              {r.author?.display_name ?? "Member"}
            </Text>
            <Text style={{ color: theme.gold, fontSize: 12 }}>{"★".repeat(r.rating)}</Text>
          </Row>
          <Text style={{ color: theme.text, fontSize: 13, marginTop: 4 }}>{r.text}</Text>
          <Row style={{ gap: 8, marginTop: 4, alignItems: "center" }}>
            {r.verified_interaction && <Badge label="Verified interaction" variant="green" />}
            <Subtitle>{timeAgo(r.created_at)}</Subtitle>
          </Row>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 4 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  avatar: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  reviewForm: { marginTop: 12, padding: 12, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  reviewInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 10, minHeight: 72, fontSize: 13 },
  reviewRow: { marginTop: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
});
