"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Card, Avatar, EmptyState, Badge, Button } from "@breedhub/ui";
import { MessageCircle, ArrowLeft, PawPrint, ShoppingBag } from "lucide-react";
import { useAuthUser, useQuery, useRealtime } from "@/lib/hooks";
import { timeAgo } from "@breedhub/shared";
import type { ClientProfile } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type ConvRow = Database["public"]["Tables"]["conversations"]["Row"];
type MsgRow = Database["public"]["Tables"]["messages"]["Row"];

interface ConvItem extends ConvRow {
  other: Pick<ClientProfile, "id" | "display_name" | "handle" | "avatar_url"> | null;
  lastMessage: string;
  lastAt: string | null;
  unread: number;
  contextLabel: string | null;
  contextHref: string | null;
}

function contextHrefFor(contextType: ConvRow["context_type"], contextId: string | null): string | null {
  if (!contextId) return null;
  if (contextType === "listing") return `/listings/${contextId}`;
  if (contextType === "dog") return `/dogs/${contextId}`;
  return null;
}

export default function MessagesSection() {
  const { user } = useAuthUser();
  const params = useSearchParams();
  const [activeId, setActiveId] = useState<string | null>(params.get("id"));
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Realtime callbacks are captured once by the subscription hook, so the open
  // thread id is read through a ref instead of closing over stale state.
  const activeIdRef = useRef<string | null>(activeId);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const { data: convs, loading, refresh: refreshConvs } = useQuery<ConvItem[]>(
    async (client) => {
      if (!user) return [];
      const { data: myParts } = await client
        .from("conversation_participants")
        .select("conversation_id")
        .eq("user_id", user.id);
      const ids = (myParts ?? []).map((p) => p.conversation_id);
      if (!ids.length) return [];

      const [convRes, partRes, msgRes, unreadRes] = await Promise.all([
        client
          .from("conversations")
          .select("*")
          .in("id", ids)
          .order("last_message_at", { ascending: false, nullsFirst: false }),
        client
          .from("conversation_participants")
          .select("conversation_id, user_id, profile:profiles(id, display_name, handle, avatar_url)")
          .in("conversation_id", ids)
          .neq("user_id", user.id),
        client
          .from("messages")
          .select("conversation_id, text, created_at")
          .in("conversation_id", ids)
          .eq("hidden", false)
          .order("created_at", { ascending: false })
          .limit(400),
        client.rpc("unread_conversation_counts"),
      ]);

      const otherByConv = new Map<string, ConvItem["other"]>();
      for (const p of partRes.data ?? []) {
        otherByConv.set(
          p.conversation_id,
          (p as unknown as { profile: ConvItem["other"] }).profile ?? null,
        );
      }

      const lastByConv = new Map<string, { text: string; at: string | null }>();
      for (const m of msgRes.data ?? []) {
        if (!lastByConv.has(m.conversation_id)) {
          lastByConv.set(m.conversation_id, { text: m.text ?? "", at: m.created_at });
        }
      }

      const unreadByConv = new Map<string, number>();
      for (const row of unreadRes.data ?? []) {
        unreadByConv.set(row.conversation_id, Number(row.unread ?? 0));
      }

      // Resolve the conversation's subject so the inbox shows what a thread is
      // about ("Re: Golden Retriever litter") instead of a bare context type.
      const convs = convRes.data ?? [];
      const listingIds = convs
        .filter((c) => c.context_type === "listing" && c.context_id)
        .map((c) => c.context_id as string);
      const dogIds = convs
        .filter((c) => c.context_type === "dog" && c.context_id)
        .map((c) => c.context_id as string);

      const [listingRes, dogRes] = await Promise.all([
        listingIds.length
          ? client.from("marketplace_listings").select("id, title").in("id", listingIds)
          : Promise.resolve({ data: [] as Array<{ id: string; title: string }> }),
        dogIds.length
          ? client.from("dogs").select("id, name").in("id", dogIds)
          : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
      ]);
      const listingTitles = new Map((listingRes.data ?? []).map((l) => [l.id, l.title]));
      const dogNames = new Map((dogRes.data ?? []).map((d) => [d.id, d.name]));

      return convs.map((c) => {
        const last = lastByConv.get(c.id);
        const label =
          c.context_type === "listing" && c.context_id
            ? (listingTitles.get(c.context_id) ?? null)
            : c.context_type === "dog" && c.context_id
              ? (dogNames.get(c.context_id) ?? null)
              : c.context_type === "breeding_inquiry"
                ? "Breeding inquiry"
                : null;
        return {
          ...c,
          other: otherByConv.get(c.id) ?? null,
          lastMessage: last?.text ?? "No messages yet",
          lastAt: c.last_message_at ?? last?.at ?? null,
          unread: unreadByConv.get(c.id) ?? 0,
          contextLabel: label,
          contextHref: contextHrefFor(c.context_type, c.context_id),
        };
      });
    },
    [user?.id],
  );

  const { data: messages, refresh: refreshMsgs } = useQuery<MsgRow[]>(
    async (client) => {
      if (!activeId) return [];
      const { data, error: err } = await client
        .from("messages")
        .select("*")
        .eq("conversation_id", activeId)
        .eq("hidden", false)
        .order("created_at", { ascending: true })
        .limit(500);
      if (err) throw new Error(err.message);
      return data as MsgRow[];
    },
    [activeId],
  );

  const markRead = async (conversationId: string) => {
    try {
      const client = getSupabaseBrowser();
      const { error: err } = await client.rpc("mark_conversation_read", {
        p_conversation: conversationId,
      });
      if (!err) refreshConvs();
    } catch {
      // Read receipts are a convenience; never block the thread on them.
    }
  };

  // Opening a thread clears its badge — server-side, so the website and every
  // app agree (the client has no UPDATE policy on messages at all).
  useEffect(() => {
    if (activeId && user) void markRead(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, user?.id]);

  useRealtime("messages", "INSERT", () => {
    refreshMsgs();
    refreshConvs();
    const open = activeIdRef.current;
    if (open) void markRead(open);
  }, undefined, !!user);

  useEffect(() => {
    const id = params.get("id");
    if (id) setActiveId(id);
  }, [params]);

  const endRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages?.length, activeId]);

  const send = async () => {
    const text = draft.trim();
    if (!text || !activeId || !user) return;
    setSending(true);
    setError(null);
    try {
      const client = getSupabaseBrowser();
      const { error: err } = await client
        .from("messages")
        .insert({ conversation_id: activeId, sender_id: user.id, text, status: "sent" });
      if (err) throw new Error(err.message);
      setDraft("");
      refreshMsgs();
      refreshConvs();
    } catch (e) {
      setError((e as Error).message || "Could not send that message. Try again.");
    } finally {
      setSending(false);
    }
  };

  const totalUnread = useMemo(
    () => (convs ?? []).reduce((sum, c) => sum + c.unread, 0),
    [convs],
  );

  if (loading && !convs) {
    return <div className="card shimmer" style={{ height: 320 }} />;
  }

  if (!convs || convs.length === 0) {
    return (
      <div>
        <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 16 }}>
          Messages
        </h1>
        <EmptyState
          icon={<MessageCircle size={48} />}
          title="No conversations yet"
          hint="Message a breeder from a listing, a dog profile, or their profile page — it all lands in this one inbox."
          action={
            <Link href="/app/marketplace">
              <Button variant="cyan" size="sm">
                Browse the marketplace
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const active = convs.find((c) => c.id === activeId) ?? convs[0];

  return (
    <div>
      <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 12 }}>
        Messages
        {totalUnread > 0 && (
          <span style={{ marginLeft: 10, verticalAlign: "middle" }}>
            <Badge variant="cyan">{totalUnread} unread</Badge>
          </span>
        )}
      </h1>

      <div className="split-pane">
        {/* Conversation list */}
        <div
          className={`pane-list ${activeId ? "hide-mobile" : ""}`}
          style={{ flex: 1, maxWidth: 320, minWidth: 220 }}
        >
          {convs.map((c) => (
            <button
              key={c.id}
              onClick={() => setActiveId(c.id)}
              aria-current={active?.id === c.id}
              style={{
                display: "flex",
                gap: 10,
                padding: "10px 12px",
                width: "100%",
                borderRadius: 12,
                border: "none",
                cursor: "pointer",
                textAlign: "left",
                marginBottom: 6,
                background: active?.id === c.id ? "rgba(0,212,255,0.08)" : "transparent",
                alignItems: "center",
              }}
            >
              <Avatar name={c.other?.display_name ?? "?"} url={c.other?.avatar_url} size={38} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontWeight: c.unread > 0 ? 800 : 700,
                    fontSize: 13,
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.other?.display_name ?? "Member"}
                  </span>
                  {c.lastAt && (
                    <span style={{ color: T.muted, fontSize: 11, fontWeight: 400, flexShrink: 0 }}>
                      {timeAgo(c.lastAt)}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                  <span
                    style={{
                      color: c.unread > 0 ? T.text : T.muted,
                      fontSize: 12,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      flex: 1,
                    }}
                  >
                    {c.lastMessage}
                  </span>
                  {c.unread > 0 && <Badge variant="cyan">{c.unread}</Badge>}
                </div>
                {c.contextLabel && (
                  <div style={{ color: T.muted, fontSize: 11, marginTop: 2, display: "flex", alignItems: "center", gap: 4 }}>
                    {c.context_type === "listing" ? <ShoppingBag size={11} /> : <PawPrint size={11} />}
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.contextLabel}
                    </span>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Thread */}
        <Card
          className="pane-detail"
          style={{
            flex: 2,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            padding: 0,
            overflow: "hidden",
            height: "calc(100vh - 210px)",
          }}
        >
          <div
            style={{
              padding: "10px 16px",
              borderBottom: `1px solid ${T.border}`,
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <button
              className="show-mobile"
              onClick={() => setActiveId(null)}
              aria-label="Back to conversations"
              style={{
                background: "none",
                border: "none",
                color: T.muted,
                cursor: "pointer",
                padding: 0,
                alignItems: "center",
              }}
            >
              <ArrowLeft size={18} />
            </button>
            <Avatar name={active.other?.display_name ?? "?"} url={active.other?.avatar_url} size={34} />
            <div style={{ minWidth: 0 }}>
              {active.other ? (
                <Link
                  href={`/users/${active.other.id}`}
                  style={{ fontWeight: 700, fontSize: 14, color: T.text, textDecoration: "none" }}
                >
                  {active.other.display_name}
                </Link>
              ) : (
                <span style={{ fontWeight: 700, fontSize: 14 }}>Member</span>
              )}
              {active.contextLabel && (
                <div style={{ color: T.muted, fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
                  {active.contextHref ? (
                    <Link href={active.contextHref} style={{ color: T.cyan, textDecoration: "none" }}>
                      Re: {active.contextLabel}
                    </Link>
                  ) : (
                    <span>Re: {active.contextLabel}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
            aria-live="polite"
          >
            {messages && messages.length === 0 && (
              <p style={{ color: T.muted, fontSize: 13, textAlign: "center", margin: "auto" }}>
                No messages yet. Say hello to {active.other?.display_name ?? "them"}.
              </p>
            )}
            {messages?.map((m) => {
              const mine = m.sender_id === user?.id;
              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: mine ? "flex-end" : "flex-start",
                    maxWidth: "75%",
                    background: mine ? "rgba(0,212,255,0.18)" : T.surface,
                    border: `1px solid ${mine ? "rgba(0,212,255,0.35)" : T.border}`,
                    borderRadius: 14,
                    borderBottomRightRadius: mine ? 4 : 14,
                    borderBottomLeftRadius: mine ? 14 : 4,
                    padding: "8px 12px",
                    fontSize: 13.5,
                    overflowWrap: "anywhere",
                  }}
                >
                  {m.text}
                  <div
                    style={{
                      color: T.muted,
                      fontSize: 10,
                      marginTop: 3,
                      textAlign: mine ? "right" : "left",
                    }}
                  >
                    {timeAgo(m.created_at)}
                    {mine && m.status === "read" ? " · Read" : ""}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          <div style={{ padding: 12, borderTop: `1px solid ${T.border}` }}>
            {error && (
              <p style={{ color: T.rose, fontSize: 12, marginBottom: 8 }} role="alert">
                {error}
              </p>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="input"
                placeholder="Write a message…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                style={{ flex: 1 }}
                aria-label="Message"
              />
              <Button variant="cyan" onClick={send} disabled={!draft.trim() || sending}>
                {sending ? "Sending…" : "Send"}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
