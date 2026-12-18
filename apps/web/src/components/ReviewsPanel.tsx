"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser, timeAgo } from "@breedhub/shared";
import { T, Card, Button, Avatar, Badge, Spinner, useToast, ToastBanner } from "@breedhub/ui";
import { Star, ShieldCheck, Flag, Pencil } from "lucide-react";
import { useAuthUser, useQuery, useRealtime } from "@/lib/hooks";

type ReviewRow = {
  id: string;
  created_at: string;
  author_id: string;
  subject_id: string;
  rating: number;
  text: string;
  verified_interaction: boolean;
  status: string;
  author: {
    id: string;
    display_name: string | null;
    handle: string | null;
    avatar_url: string | null;
  } | null;
};

interface Reputation {
  user_id: string;
  count: number;
  average: number;
  distribution: Record<string, number>;
}

/**
 * Reviews for a BreedHub member.
 *
 * Reviews are canonical `reviews` rows shared by every client. The rules that
 * matter are enforced in the database, not here:
 *   • one review per reviewer per subject (unique constraint)
 *   • no self-reviews (check constraint)
 *   • `verified_interaction` is computed server-side from real BreedHub
 *     activity (a conversation, a transaction on the subject's listing, or a
 *     breeding inquiry) — a client cannot claim it
 *   • a reviewer may edit their own text but cannot change the review's status
 *     or rating metadata, and neither party may delete a review
 *   • only an administrator can hide, restore, or remove a review
 */
export default function ReviewsPanel({ subjectId }: { subjectId: string }) {
  const { user } = useAuthUser();
  const { toast, show } = useToast();

  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const reputation = useQuery<Reputation>(
    async (client) => {
      const { data, error } = await client.rpc("user_reputation", { p_user_id: subjectId });
      if (error) throw new Error(error.message);
      return data as Reputation;
    },
    [subjectId],
  );

  const reviews = useQuery<ReviewRow[]>(
    async (client) => {
      const { data, error } = await client
        .from("reviews")
        .select(
          "id,created_at,author_id,subject_id,rating,text,verified_interaction,status,author:profiles!reviews_author_id_fkey(id,display_name,handle,avatar_url)",
        )
        .eq("subject_id", subjectId)
        .eq("status", "visible")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as ReviewRow[];
    },
    [subjectId, user?.id],
  );

  useRealtime("reviews", "*", () => {
    reviews.refresh();
    reputation.refresh();
  }, undefined, true);

  // My existing review (if any) — the unique constraint allows exactly one.
  const mine = reviews.data?.find((r) => r.author_id === user?.id) ?? null;

  useEffect(() => {
    if (mine && !formOpen) {
      setRating(mine.rating);
      setText(mine.text);
      setEditingId(mine.id);
    }
  }, [mine, formOpen]);

  const isSelf = !!user && user.id === subjectId;

  const save = async () => {
    if (!user) return show("Sign in to write a review.");
    if (!text.trim()) return show("Please write a few words.");
    setBusy(true);
    try {
      const client = getSupabaseBrowser();
      if (editingId) {
        // Editing keeps status and verification intact — enforced by trigger.
        const { error } = await client
          .from("reviews")
          .update({ rating, text: text.trim() })
          .eq("id", editingId);
        if (error) throw new Error(error.message);
        show("Review updated.");
      } else {
        const { error } = await client.from("reviews").insert({
          subject_id: subjectId,
          author_id: user.id,
          rating,
          text: text.trim(),
          status: "visible",
        });
        if (error) throw new Error(error.message);
        show("Review posted.");
      }
      setFormOpen(false);
      reviews.refresh();
      reputation.refresh();
    } catch (e) {
      const message = (e as Error).message;
      show(
        message.includes("reviews_no_self")
          ? "You cannot review yourself."
          : message.includes("reviews_author_subject_idx")
            ? "You have already reviewed this member — edit your existing review instead."
            : message,
      );
    } finally {
      setBusy(false);
    }
  };

  const report = async (reviewId: string) => {
    if (!user) return show("Sign in to report a review.");
    const client = getSupabaseBrowser();
    const { error } = await client.from("reports").insert({
      reporter_id: user.id,
      target_type: "review",
      target_id: reviewId,
      category: "other",
      description: "Reported from a profile",
    });
    if (error) return show(error.message);
    show("Reported — our moderators will review it.");
  };

  const rep = reputation.data;
  const average = rep?.average ?? 0;
  const count = rep?.count ?? 0;

  return (
    <Card style={{ padding: 18, marginTop: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Star size={22} fill={count > 0 ? T.gold : "none"} color={T.gold} />
            <span className="font-display" style={{ fontSize: 22, fontWeight: 800 }}>
              {count > 0 ? Number(average).toFixed(1) : "—"}
            </span>
          </div>
          <div style={{ color: T.muted, fontSize: 12.5 }}>
            {count === 0 ? "No reviews yet" : `${count} review${count === 1 ? "" : "s"}`}
          </div>
        </div>

        {!isSelf && user && (
          <Button
            size="sm"
            variant={mine ? "ghost" : "gold"}
            onClick={() => {
              setFormOpen((v) => !v);
              if (!mine) {
                setEditingId(null);
                setRating(5);
                setText("");
              }
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Pencil size={13} /> {mine ? "Edit your review" : "Write a review"}
            </span>
          </Button>
        )}
        {!user && <div style={{ color: T.muted, fontSize: 12.5 }}>Sign in to write a review</div>}
        {isSelf && <div style={{ color: T.muted, fontSize: 12.5 }}>You cannot review yourself.</div>}
      </div>

      {/* Rating distribution */}
      {count > 0 && (
        <div style={{ display: "grid", gap: 4, marginTop: 12 }}>
          {[5, 4, 3, 2, 1].map((r) => {
            const n = Number(rep?.distribution?.[String(r)] ?? 0);
            const pct = count ? Math.round((n / count) * 100) : 0;
            return (
              <div key={r} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: T.muted }}>
                <span style={{ width: 12 }}>{r}</span>
                <Star size={11} fill={T.gold} color={T.gold} />
                <div style={{ flex: 1, height: 6, borderRadius: 999, background: T.surface, overflow: "hidden" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: T.gold }} />
                </div>
                <span style={{ width: 24, textAlign: "right" }}>{n}</span>
              </div>
            );
          })}
        </div>
      )}

      {formOpen && (
        <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: T.surface, border: `1px solid ${T.border}` }}>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
            {editingId ? "Edit your review" : "Your review"}
          </div>
          <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
            {[1, 2, 3, 4, 5].map((r) => (
              <button
                key={r}
                onClick={() => setRating(r)}
                className="react-btn"
                aria-label={`${r} star${r === 1 ? "" : "s"}`}
                style={{ color: T.gold, display: "flex" }}
              >
                <Star size={20} fill={r <= rating ? T.gold : "none"} />
              </button>
            ))}
          </div>
          <textarea
            className="textarea"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Share your experience — communication, health testing, how the puppies were raised…"
            style={{ fontSize: 13.5 }}
          />
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <Button size="sm" variant="cyan" onClick={save} disabled={busy || !text.trim()}>
              {busy ? "Saving…" : editingId ? "Save changes" : "Post review"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
          </div>
          <div style={{ color: T.muted, fontSize: 11, marginTop: 8 }}>
            Reviews are moderated. A moderator can hide a review that breaks the Community Guidelines, but neither
            you nor the member you reviewed can delete one.
          </div>
        </div>
      )}

      {reviews.loading && <div style={{ marginTop: 14 }}><Spinner /></div>}
      {reviews.error && <div style={{ color: T.muted, fontSize: 12.5, marginTop: 12 }}>{reviews.error}</div>}

      {reviews.data?.length === 0 && !reviews.loading && (
        <div style={{ color: T.muted, fontSize: 12.5, marginTop: 14 }}>
          No reviews yet.
        </div>
      )}

      {reviews.data?.map((r) => (
        <div key={r.id} style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", gap: 10 }}>
            <Link href={`/users/${r.author?.id ?? r.author_id}`}>
              <Avatar name={r.author?.display_name ?? "?"} url={r.author?.avatar_url} size={34} />
            </Link>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Link
                  href={`/users/${r.author?.id ?? r.author_id}`}
                  style={{ color: "inherit", fontWeight: 700, fontSize: 13.5, textDecoration: "none" }}
                >
                  {r.author?.display_name ?? "Member"}
                </Link>
                <span style={{ display: "inline-flex", gap: 1 }}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} size={12} fill={s <= r.rating ? T.gold : "none"} color={T.gold} />
                  ))}
                </span>
                {r.verified_interaction && (
                  <Badge variant="green">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <ShieldCheck size={11} /> Verified interaction
                    </span>
                  </Badge>
                )}
                <span style={{ color: T.muted, fontSize: 11.5 }}>{timeAgo(r.created_at)}</span>
              </div>
              <div style={{ fontSize: 13.5, lineHeight: 1.6, marginTop: 4, whiteSpace: "pre-wrap" }}>{r.text}</div>
            </div>
            {user && user.id !== r.author_id && (
              <button
                className="react-btn"
                onClick={() => report(r.id)}
                title="Report this review"
                style={{ color: T.muted, display: "flex", alignSelf: "flex-start" }}
              >
                <Flag size={13} />
              </button>
            )}
          </div>
        </div>
      ))}

      {toast && <ToastBanner message={toast} />}
    </Card>
  );
}
