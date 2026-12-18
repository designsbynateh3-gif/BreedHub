"use client";
import { useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser, timeAgo } from "@breedhub/shared";
import { T, Button, Avatar, useToast, ToastBanner, Spinner } from "@breedhub/ui";
import { Trash2, Flag, Send } from "lucide-react";
import { useAuthUser, useQuery, useRealtime } from "@/lib/hooks";

type CommentRow = {
  id: string;
  created_at: string;
  text: string;
  author_id: string;
  author: {
    id: string;
    display_name: string | null;
    handle: string | null;
    avatar_url: string | null;
  } | null;
};

/**
 * The comment thread for a post.
 *
 * Comments are canonical `comments` rows — the same records the Buyer, Breeder,
 * Ambassador and Admin apps read and write — so a comment left here appears in
 * every app and vice versa. `posts.comment_count` is maintained by a database
 * trigger, so the count on the card matches the thread everywhere.
 */
export default function PostComments({
  postId,
  onChanged,
}: {
  postId: string;
  /** Let the parent refresh its post list so counters stay in sync. */
  onChanged?: () => void;
}) {
  const { user } = useAuthUser();
  const { toast, show } = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);

  const comments = useQuery<CommentRow[]>(
    async (client) => {
      const { data, error } = await client
        .from("comments")
        .select(
          "id,created_at,text,author_id,author:profiles!comments_author_id_fkey(id,display_name,handle,avatar_url)",
        )
        .eq("post_id", postId)
        .eq("hidden", false)
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as CommentRow[];
    },
    [postId, user?.id],
  );

  useRealtime("comments", "*", () => comments.refresh(), undefined, true);

  const submit = async () => {
    if (!user) return show("Sign in to comment.");
    if (!text.trim()) return;
    setBusy(true);
    try {
      const client = getSupabaseBrowser();
      const { error } = await client
        .from("comments")
        .insert({ post_id: postId, author_id: user.id, text: text.trim() });
      if (error) throw new Error(error.message);
      setText("");
      comments.refresh();
      onChanged?.();
    } catch (e) {
      show((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    const client = getSupabaseBrowser();
    // RLS allows authors to delete their own comments (and admins any).
    const { error } = await client.from("comments").delete().eq("id", id);
    if (error) return show(error.message);
    comments.refresh();
    onChanged?.();
  };

  const report = async (commentId: string) => {
    if (!user) return show("Sign in to report a comment.");
    setReporting(commentId);
    try {
      const client = getSupabaseBrowser();
      const { error } = await client.from("reports").insert({
        reporter_id: user.id,
        target_type: "comment",
        target_id: commentId,
        category: "other",
        description: "Reported from the feed",
      });
      if (error) throw new Error(error.message);
      show("Reported — our moderators will review it.");
    } catch (e) {
      show((e as Error).message);
    } finally {
      setReporting(null);
    }
  };

  return (
    <div style={{ marginTop: 10, borderTop: `1px solid ${T.border}`, paddingTop: 10 }}>
      {comments.loading && <Spinner size={18} />}
      {comments.error && <div style={{ color: T.muted, fontSize: 12.5 }}>{comments.error}</div>}

      {comments.data?.length === 0 && (
        <div style={{ color: T.muted, fontSize: 12.5, marginBottom: 8 }}>
          No comments yet — be the first.
        </div>
      )}

      {comments.data?.map((c) => (
        <div key={c.id} style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <Link href={`/users/${c.author?.id ?? c.author_id}`}>
            <Avatar name={c.author?.display_name ?? "?"} url={c.author?.avatar_url} size={30} />
          </Link>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5 }}>
              <Link
                href={`/users/${c.author?.id ?? c.author_id}`}
                style={{ color: "inherit", fontWeight: 700, textDecoration: "none" }}
              >
                {c.author?.display_name ?? "Member"}
              </Link>{" "}
              <span style={{ color: T.muted }}>@{c.author?.handle ?? "unknown"}</span>{" "}
              <span style={{ color: T.muted }}>· {timeAgo(c.created_at)}</span>
            </div>
            <div style={{ fontSize: 13.5, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{c.text}</div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            {user?.id === c.author_id && (
              <button
                onClick={() => remove(c.id)}
                className="react-btn"
                title="Delete your comment"
                style={{ color: T.muted, display: "flex" }}
              >
                <Trash2 size={13} />
              </button>
            )}
            {user && user.id !== c.author_id && (
              <button
                onClick={() => report(c.id)}
                disabled={reporting === c.id}
                className="react-btn"
                title="Report this comment"
                style={{ color: T.muted, display: "flex", opacity: reporting === c.id ? 0.5 : 1 }}
              >
                <Flag size={13} />
              </button>
            )}
          </div>
        </div>
      ))}

      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
        <input
          className="input"
          placeholder={user ? "Add a comment…" : "Sign in to comment"}
          value={text}
          disabled={!user || busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          style={{ fontSize: 13 }}
        />
        <Button size="sm" variant="cyan" onClick={submit} disabled={!user || busy || !text.trim()}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Send size={13} /> Post
          </span>
        </Button>
      </div>

      {toast && <ToastBanner message={toast} />}
    </div>
  );
}
