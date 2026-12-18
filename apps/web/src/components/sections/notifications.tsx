"use client";
import Link from "next/link";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Card, Avatar, EmptyState } from "@breedhub/ui";
import {
  Heart,
  MessageCircle,
  UserPlus,
  Send,
  ShoppingBag,
  Bookmark,
  PawPrint,
  Handshake,
  Crown,
  PartyPopper,
  Gem,
  Settings,
  Star,
  Flag,
  ShieldAlert,
  Bell,
  type LucideIcon,
} from "lucide-react";
import { useAuthUser, useQuery, useRealtime } from "@/lib/hooks";
import { timeAgo } from "@breedhub/shared";
import type { Database } from "@breedhub/shared";

type NotifRow = Database["public"]["Tables"]["notifications"]["Row"];
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

export default function NotificationsSection() {
  const { user } = useAuthUser();
  const { data, loading, refresh } = useQuery<Array<NotifRow & { actor: Pick<ProfileRow, "display_name" | "avatar_url" | "handle"> | null }>>(
    async (client) => {
      if (!user) return [];
      const { data } = await client
        .from("notifications")
        .select("*, actor:profiles(id,display_name,avatar_url,handle)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      const rows = (data as unknown as Array<NotifRow & { actor: Pick<ProfileRow, "display_name" | "avatar_url" | "handle"> | null }>) ?? [];
      // mark all as read
      await client
        .from("notifications")
        .update({ read: true })
        .eq("user_id", user.id)
        .eq("read", false);
      refresh();
      return rows;
    },
    [user?.id],
  );

  useRealtime("notifications", "INSERT", () => refresh(), { column: "user_id", value: user?.id ?? "" }, !!user);

  const icons: Record<string, LucideIcon> = {
    like: Heart,
    comment: MessageCircle,
    follow: UserPlus,
    message: Send,
    marketplace: ShoppingBag,
    saved_listing: Bookmark,
    breeding_inquiry: PawPrint,
    inquiry_response: Handshake,
    subscription: Crown,
    referral_conversion: PartyPopper,
    ambassador: Gem,
    account: Settings,
    review: Star,
    report: Flag,
    admin_alert: ShieldAlert,
  };

  return (
    <div style={{ maxWidth: 560 }}>
      <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, marginBottom: 16 }}>Notifications</h1>
      {loading && <Card className="shimmer" style={{ height: 120 }} />}
      {!loading && (!data || data.length === 0) && (
        <EmptyState icon={<Bell size={48} />} title="All caught up" hint="Likes, comments, follows, and inquiries will show up here." />
      )}
      {data?.map((n) => (
        <Card key={n.id} style={{ padding: "12px 14px", marginBottom: 8, display: "flex", gap: 12, alignItems: "center" }}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 34, height: 34, borderRadius: 10, background: T.surface }}>{(() => { const Icon = icons[n.type] ?? Bell; return <Icon size={18} />; })()}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{n.title}</div>
            {n.body && <div style={{ color: T.muted, fontSize: 12.5 }}>{n.body}</div>}
            <div style={{ color: T.muted, fontSize: 11, marginTop: 2 }}>{timeAgo(n.created_at)}</div>
          </div>
          {n.link && (
            <Link href={n.link} className="btn btn-ghost" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
              View
            </Link>
          )}
        </Card>
      ))}
    </div>
  );
}