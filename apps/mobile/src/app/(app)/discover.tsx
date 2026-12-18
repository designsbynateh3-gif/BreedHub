import * as React from "react";
import { FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Field, Button, Card, Row, Subtitle, Title } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import { api } from "@/lib/api";
import { pickPhoto, uploadPhoto } from "@/lib/media";
import { timeAgo, STORAGE_BUCKETS } from "@breedhub/shared";

type PostRow = {
  id: string;
  text?: string;
  created_at: string;
  hidden: boolean;
  like_count: number;
  comment_count: number;
  author?: { display_name?: string | null; handle?: string | null; avatar_url?: string | null };
  post_media?: Array<{ url: string; kind: string }> | null;
  likes: Array<{ id: string; user_id: string }>;
};

type ProcessedPost = Omit<PostRow, "likes"> & { liked_by_me: boolean; my_like_id: string | null };

export default function DiscoverScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const [posts, setPosts] = React.useState<ProcessedPost[]>([]);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [openComments, setOpenComments] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [photoUrl, setPhotoUrl] = React.useState<string | null>(null);
  const [posting, setPosting] = React.useState(false);
  const [attaching, setAttaching] = React.useState(false);
  const [postError, setPostError] = React.useState<string | null>(null);

  // Debounce: the previous version queried on EVERY keystroke, so typing a
  // six-letter word fired six full post fetches with their likes joined.
  React.useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = React.useCallback(async () => {
    let query = supabase
      .from("posts")
      .select(
        "id,text,created_at,hidden,like_count,comment_count,author:profiles!posts_author_id_fkey(display_name,handle,avatar_url),post_media(url,kind),likes(id,user_id)",
      )
      .eq("hidden", false)
      .order("created_at", { ascending: false })
      .limit(30);
    // `.or()` takes PostgREST filter SYNTAX, so raw input could inject operators
    // (a comma starts a new filter, parentheses group them, `%` is a wildcard).
    // Strip the structural characters and search for a literal phrase instead.
    const term = search.replace(/[,()\\%_"']/g, " " ).replace(/\s+/g, " ").trim();
    if (term) {
      query = query.or(`text.ilike.%${term}%`);
    }
    const { data } = await query;
    const rows = (data ?? []) as unknown as PostRow[];
    const me = session?.user?.id;
    setPosts(
      rows.map((r) => {
        const mine = (r.likes ?? []).find((l) => l.user_id === me);
        return { ...r, liked_by_me: !!mine, my_like_id: mine?.id ?? null };
      }),
    );
  }, [session?.user?.id, search]);

  React.useEffect(() => {
    load();
  }, [load]);

  /**
   * Likes are stored as `(user_id, target_type, target_id)`.
   *
   * The previous version wrote a `post_id` column that does not exist on
   * `likes`, so liking a post from this app silently failed and never reached
   * the website. `like_count` is now maintained by a database trigger, so the
   * number here and on the web are the same value.
   */
  /** Attach a photo to the draft using the shared upload pipeline. */
  const attachPhoto = async () => {
    setPostError(null);
    setAttaching(true);
    try {
      const pick = await pickPhoto();
      if (!pick) return;
      const uploaded = await uploadPhoto(STORAGE_BUCKETS.posts, pick);
      setPhotoUrl(uploaded.url);
    } catch (e) {
      setPostError(e instanceof Error ? e.message : "Could not attach that photo.");
    } finally {
      setAttaching(false);
    }
  };

  const publish = async () => {
    if (!draft.trim() && !photoUrl) return;
    setPosting(true);
    setPostError(null);
    try {
      const res = await api.createPost(draft, photoUrl);
      if (res.error) {
        setPostError(res.error);
        return;
      }
      setDraft("");
      setPhotoUrl(null);
      await load();
    } finally {
      setPosting(false);
    }
  };

  const toggleLike = async (post: ProcessedPost) => {
    const me = session?.user?.id;
    if (!me) return;
    if (post.my_like_id) {
      await supabase.from("likes").delete().eq("id", post.my_like_id);
    } else {
      await supabase
        .from("likes")
        .insert({ user_id: me, target_type: "post", target_id: post.id });
    }
    load();
  };

  return (
    <View style={{ backgroundColor: theme.bg, flex: 1 }}>
      <View style={styles.header}>
        <Title>Discover</Title>
        <Subtitle>Community timeline — what breeders and owners are sharing.</Subtitle>
        <View style={{ marginTop: 8 }}>
          <Field
            label="Search posts"
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search…"
          />
        </View>
      </View>

      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 8, paddingHorizontal: 20, paddingBottom: insets.bottom + 20 }}
        data={posts}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={
          <View>
            {/* Composer — every member (buyer, breeder, ambassador, admin) can
                publish to the same community timeline the website shows. */}
            <Card style={{ marginBottom: 10 }}>
              <Title style={{ fontSize: 16, marginBottom: 8 }}>Share something</Title>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Litter news, a training win, a photo of your dog…"
                placeholderTextColor={theme.muted}
                multiline
                style={[
                  styles.composer,
                  { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface },
                ]}
              />
              {photoUrl ? (
                <Row style={{ marginTop: 8, alignItems: "center", gap: 8 }}>
                  <Image source={{ uri: photoUrl }} style={styles.preview} contentFit="cover" transition={120} />
                  <Button label="Remove photo" variant="ghost" onPress={() => setPhotoUrl(null)} />
                </Row>
              ) : null}
              {postError ? <Text style={{ color: theme.danger, fontSize: 12, marginTop: 8 }}>{postError}</Text> : null}
              <Row style={{ marginTop: 10, gap: 8 }}>
                <Button
                  label={photoUrl ? "Photo attached" : "Add photo"}
                  icon="camera"
                  variant="ghost"
                  loading={attaching}
                  onPress={attachPhoto}
                />
                <Button
                  label="Post"
                  icon="send"
                  loading={posting}
                  disabled={(!draft.trim() && !photoUrl) || posting}
                  onPress={publish}
                />
              </Row>
            </Card>
            <Title>Posts</Title>
          </View>
        }
        ListEmptyComponent={<Subtitle>No posts match your search.</Subtitle>}
        renderItem={({ item }) => (
          <Card>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{item.author?.display_name || "Someone"}</Text>
              <Subtitle>@{item.author?.handle || "…"}</Subtitle>
            </View>
            {item.post_media && item.post_media.length > 0 ? (
              <View style={{ marginTop: 8, gap: 6 }}>
                {item.post_media
                  .filter((m) => m.kind === "photo")
                  .map((m) => (
                    <Image key={m.url} source={{ uri: m.url }} style={styles.postImage} contentFit="cover" transition={150} />
                  ))}
              </View>
            ) : null}
            {item.text ? <Text style={{ color: theme.text, marginVertical: 8 }}>{item.text}</Text> : null}
            <View style={styles.foot}>
              <Subtitle>{timeAgo(item.created_at)}</Subtitle>
              <Row style={{ gap: 8 }}>
                <Button
                  label={`${item.like_count ?? 0}`}
                  icon="heart"
                  onPress={() => toggleLike(item)}
                  variant={item.liked_by_me ? "primary" : "ghost"}
                />
                <Button
                  label={`${item.comment_count ?? 0}`}
                  icon="message-circle"
                  onPress={() => setOpenComments((v) => (v === item.id ? null : item.id))}
                  variant={openComments === item.id ? "primary" : "ghost"}
                />
              </Row>
            </View>
            {openComments === item.id && (
              <CommentThread postId={item.id} onChanged={load} />
            )}
          </Card>
        )}
      />
    </View>
  );
}

/**
 * Comment thread for a post. Comments written here appear on the website and in
 * every other app because they are the same canonical `comments` rows, and the
 * post's `comment_count` is recomputed by a database trigger.
 */
function CommentThread({ postId, onChanged }: { postId: string; onChanged: () => void }) {
  const theme = useTheme();
  const { session } = useAuth();
  const [comments, setComments] = React.useState<Awaited<ReturnType<typeof api.fetchPostComments>>>([]);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setComments(await api.fetchPostComments(postId));
  }, [postId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await api.addComment(postId, text);
      if (!res.error) {
        setText("");
        await load();
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    await api.deleteComment(id);
    await load();
    onChanged();
  };

  const me = session?.user?.id;

  return (
    <View style={[styles.thread, { borderTopColor: theme.border }]}>
      {comments.length === 0 && <Subtitle>No comments yet — be the first.</Subtitle>}
      {comments.map((c) => (
        <View key={c.id} style={{ marginBottom: 10 }}>
          <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "600", fontSize: 12.5 }}>
                {c.author?.display_name ?? "Member"}{" "}
                <Text style={{ color: theme.muted, fontWeight: "400" }}>
                  @{c.author?.handle ?? "unknown"} · {timeAgo(c.created_at)}
                </Text>
              </Text>
              <Text style={{ color: theme.text, fontSize: 13, marginTop: 2 }}>{c.text}</Text>
            </View>
            {me === c.author_id && (
              <Button label="Delete" variant="ghost" onPress={() => remove(c.id)} />
            )}
          </Row>
        </View>
      ))}

      <Row style={{ gap: 8, marginTop: 6, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={me ? "Add a comment…" : "Sign in to comment"}
            placeholderTextColor={theme.muted}
            editable={!!me && !busy}
            style={[
              styles.commentInput,
              { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface },
            ]}
          />
        </View>
        <Button label="Post" onPress={submit} loading={busy} disabled={!me || !text.trim()} />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  composer: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, minHeight: 64, textAlignVertical: "top" },
  preview: { width: 56, height: 56, borderRadius: 8 },
  postImage: { width: "100%", height: 200, borderRadius: 10 },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  thread: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  commentInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
});
