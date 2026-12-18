"use client";
import { useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Card, Avatar, EmptyState, useToast, ToastBanner } from "@breedhub/ui";
import { Dog, Heart, MessageCircle, Share2 } from "lucide-react";
import { useAuthUser, useQuery, useRealtime } from "@/lib/hooks";
import PostComments from "@/components/PostComments";
import { timeAgo } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type PostRow = Database["public"]["Tables"]["posts"]["Row"];
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

interface FeedPost extends PostRow {
  author: Pick<ProfileRow, "id" | "display_name" | "handle" | "avatar_url" | "kennel_name"> | null;
  media: string[];
  liked: boolean;
  myLikeId: string | null;
}

export default function FeedSection() {
  const { user } = useAuthUser();
  const [text, setText] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [posting, setPosting] = useState(false);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const { toast, show } = useToast();

  const feed = useQuery<FeedPost[]>(
    async (client) => {
      const { data: posts, error } = await client
        .from("posts")
        .select("*, author:profiles!posts_author_id_fkey(id,display_name,handle,avatar_url,kennel_name)")
        .eq("hidden", false)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw new Error(error.message);

      const ids = (posts ?? []).map((p: PostRow) => p.id);
      const { data: media } = await client
        .from("post_media")
        .select("post_id,url")
        .in("post_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);

      let likedMap: Record<string, string> = {};
      if (user) {
        const { data: likes } = await client
          .from("likes")
          .select("id,target_id")
          .eq("user_id", user.id)
          .eq("target_type", "post");
        likedMap = Object.fromEntries((likes ?? []).map((l) => [String(l.target_id), l.id]));
      }

      return (posts as unknown as Array<PostRow & { author: FeedPost["author"] }>).map((p) => ({
        ...p,
        media: (media ?? []).filter((m) => m.post_id === p.id).map((m) => m.url).sort(),
        liked: !!likedMap[String(p.id)],
        myLikeId: likedMap[String(p.id)] ?? null,
      }));
    },
    [user?.id],
  );

  useRealtime("posts", "INSERT", () => feed.refresh(), undefined, true);
  useRealtime("likes", "INSERT", () => feed.refresh(), undefined, true);

  const post = async () => {
    if (!text.trim()) return;
    setPosting(true);
    try {
      const client = getSupabaseBrowser();
      const { data: inserted, error } = await client
        .from("posts")
        .insert({ author_id: user!.id, text: text.trim(), kind: mediaUrl ? "photo" : "text" })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      if (mediaUrl) {
        await client.from("post_media").insert({ post_id: inserted!.id, kind: "photo", url: mediaUrl });
      }
      setText("");
      setMediaUrl("");
      feed.refresh();
    } catch (e) {
      show((e as Error).message);
    } finally {
      setPosting(false);
    }
  };

  const toggleLike = async (p: FeedPost) => {
    if (!user) return;
    const client = getSupabaseBrowser();
    if (p.myLikeId) {
      await client.from("likes").delete().eq("id", p.myLikeId);
    } else {
      await client.from("likes").insert({ user_id: user.id, target_type: "post", target_id: p.id });
    }
    feed.refresh();
  };

  return (
    <div>
      <div style={{ maxWidth: 640 }}>
        <Card style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 12 }}>
            <Avatar name={user?.email ?? "?"} size={40} />
            <div style={{ flex: 1 }}>
              <textarea
                className="textarea"
                rows={3}
                placeholder="Share a litter update, a show win, or your favorite dog today…"
                value={text}
                onChange={(e) => setText(e.target.value)}
                style={{ fontSize: 14 }}
              />
              <input
                className="input"
                placeholder="Image URL (optional)"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                style={{ marginTop: 8, fontSize: 13 }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
                <Button variant="cyan" size="sm" onClick={post} disabled={posting || !text.trim()}>
                  {posting ? "Posting…" : "Post"}
                </Button>
              </div>
            </div>
          </div>
        </Card>

        {feed.loading && <Card className="shimmer" style={{ height: 160 }} />}
        {!feed.loading && (!feed.data || feed.data.length === 0) && (
          <EmptyState
            icon={<Dog size={48} />}
            title="No posts yet"
            hint="Follow breeders and dogs to fill your feed with beautiful updates."
          />
        )}
        {feed.data?.map((p) => (
          <Card key={p.id} style={{ padding: 16, marginBottom: 14 }}>
            <div style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "center" }}>
              <Link href={`/users/${p.author?.id ?? ""}`}>
                <Avatar name={p.author?.display_name ?? "?"} url={p.author?.avatar_url} size={38} />
              </Link>
              <div>
                <Link href={`/users/${p.author?.id ?? ""}`} style={{ color: "inherit", textDecoration: "none" }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {p.author?.display_name ?? "BreedHub Member"}
                    {p.author?.kennel_name && <span style={{ color: T.muted }}> · {p.author.kennel_name}</span>}
                  </div>
                </Link>
                <div style={{ color: T.muted, fontSize: 12 }}>@{p.author?.handle ?? "unknown"} · {timeAgo(p.created_at)}</div>
              </div>
            </div>
            {p.text && (
              <p style={{ fontSize: 14, lineHeight: 1.6, marginBottom: 10, whiteSpace: "pre-wrap" }}>{p.text}</p>
            )}
            {p.media.length > 0 && (
              <div style={{ display: "grid", gap: 6, gridTemplateColumns: p.media.length > 1 ? "1fr 1fr" : "1fr", marginBottom: 10 }}>
                {p.media.map((u, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={u + i} src={u} alt="" style={{ width: "100%", borderRadius: 12, aspectRatio: p.media.length > 1 ? "1/1" : "4/3", objectFit: "cover" }} />
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 18, marginTop: 8 }}>
              <button onClick={() => toggleLike(p)} className="react-btn" style={{ color: p.liked ? T.rose : T.muted, display: "flex", alignItems: "center", gap: 5 }}>
                <Heart size={15} fill={p.liked ? T.rose : "none"} /> {p.like_count ?? 0}
              </button>
              <button
                className="react-btn"
                onClick={() => setOpenComments((v) => (v === p.id ? null : p.id))}
                style={{
                  color: openComments === p.id ? T.cyan : T.muted,
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <MessageCircle size={15} /> {p.comment_count ?? 0}
              </button>
              <button className="react-btn" onClick={() => show("Share link copied")} style={{ color: T.muted, display: "flex", alignItems: "center", gap: 5 }}>
                <Share2 size={15} /> {(p.share_count ?? 0)}
              </button>
            </div>
            {openComments === p.id && (
              <PostComments postId={p.id} onChanged={() => feed.refresh()} />
            )}
          </Card>
        ))}
      </div>
      {toast && <ToastBanner message={toast} />}
    </div>
  );
}