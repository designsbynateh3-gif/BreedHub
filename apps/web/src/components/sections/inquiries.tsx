"use client";
import { useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Card, Badge, Button, EmptyState, Spinner, SectionHeader, useToast, ToastBanner } from "@breedhub/ui";
import { Inbox as InboxIcon, PawPrint, MessageCircle } from "lucide-react";
import { useAuthUser, useMyEntitlement, useQuery } from "@/lib/hooks";
import { timeAgo, MARKETPLACE_INQUIRY_STATUS_LABELS } from "@breedhub/shared";
import type { Database, MarketplaceInquiryStatus } from "@breedhub/shared";

type InquiryRow = Database["public"]["Tables"]["marketplace_inquiries"]["Row"];

interface InquiryItem extends InquiryRow {
  breeder: {
    id: string;
    display_name: string;
    handle: string;
    avatar_url: string | null;
    kennel_name: string | null;
  } | null;
  subjectLabel: string;
  subjectHref: string | null;
}

type BadgeVariant = "cyan" | "gold" | "violet" | "green" | "rose" | "muted";

const STATUS_VARIANT: Record<MarketplaceInquiryStatus, BadgeVariant> = {
  new: "gold",
  reviewing: "violet",
  contacted: "cyan",
  approved: "green",
  declined: "rose",
  reserved: "cyan",
  completed: "muted",
  withdrawn: "muted",
};

export default function InquiriesSection() {
  const { user } = useAuthUser();
  const { data: ent } = useMyEntitlement();
  const { toast, show } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: sent, loading, refresh } = useQuery<InquiryItem[]>(
    async (client) => {
      if (!user) return [];
      const { data: rows, error } = await client
        .from("marketplace_inquiries")
        .select("*")
        .eq("buyer_id", user.id)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw new Error(error.message);
      const inquiries = rows ?? [];
      if (!inquiries.length) return [];

      // Resolve related records in batches rather than relying on PostgREST FK
      // hints — the names of the foreign keys are not part of the app contract.
      const breederIds = [...new Set(inquiries.map((i) => i.breeder_id))];
      const listingIds = [...new Set(inquiries.map((i) => i.listing_id).filter(Boolean))] as string[];
      const dogIds = [...new Set(inquiries.map((i) => i.dog_id).filter(Boolean))] as string[];
      const litterIds = [...new Set(inquiries.map((i) => i.litter_id).filter(Boolean))] as string[];

      const [breeders, listings, dogs, litters] = await Promise.all([
        client
          .from("profiles")
          .select("id, display_name, handle, avatar_url, kennel_name")
          .in("id", breederIds),
        listingIds.length
          ? client.from("marketplace_listings").select("id, title").in("id", listingIds)
          : Promise.resolve({ data: [] as Array<{ id: string; title: string }> }),
        dogIds.length
          ? client.from("dogs").select("id, name").in("id", dogIds)
          : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
        litterIds.length
          ? client.from("litters").select("id, breed_text").in("id", litterIds)
          : Promise.resolve({ data: [] as Array<{ id: string; breed_text: string | null }> }),
      ]);

      const breederById = new Map((breeders.data ?? []).map((b) => [b.id, b]));
      const listingById = new Map((listings.data ?? []).map((l) => [l.id, l.title]));
      const dogById = new Map((dogs.data ?? []).map((d) => [d.id, d.name]));
      const litterById = new Map((litters.data ?? []).map((l) => [l.id, l.breed_text]));

      return inquiries.map((i) => {
        let subjectLabel = "General inquiry";
        let subjectHref: string | null = null;
        if (i.listing_id) {
          subjectLabel = listingById.get(i.listing_id) ?? "A listing";
          subjectHref = `/listings/${i.listing_id}`;
        } else if (i.dog_id) {
          subjectLabel = dogById.get(i.dog_id) ?? "A dog";
          subjectHref = `/dogs/${i.dog_id}`;
        } else if (i.litter_id) {
          subjectLabel = litterById.get(i.litter_id)
            ? `${litterById.get(i.litter_id)} litter`
            : "A litter";
        }
        return {
          ...i,
          breeder: breederById.get(i.breeder_id) ?? null,
          subjectLabel,
          subjectHref,
        };
      });
    },
    [user?.id],
  );

  const { data: incomingOpen } = useQuery<number>(
    async (client) => {
      if (!user || !ent?.hasBreeder) return 0;
      const { count } = await client
        .from("marketplace_inquiries")
        .select("id", { count: "exact", head: true })
        .eq("breeder_id", user.id)
        .in("status", ["new", "reviewing", "contacted"]);
      return count ?? 0;
    },
    [user?.id, ent?.hasBreeder],
  );

  const withdraw = async (id: string) => {
    setBusyId(id);
    try {
      const client = getSupabaseBrowser();
      const { error } = await client
        .from("marketplace_inquiries")
        .update({ status: "withdrawn" })
        .eq("id", id)
        .eq("buyer_id", user?.id ?? "");
      if (error) throw new Error(error.message);
      show("Inquiry withdrawn");
      refresh();
    } catch (e) {
      show((e as Error).message || "Could not withdraw that inquiry.");
    } finally {
      setBusyId(null);
    }
  };

  const open = (sent ?? []).filter((i) => i.status !== "withdrawn" && i.status !== "completed");
  const closed = (sent ?? []).filter((i) => i.status === "withdrawn" || i.status === "completed");

  return (
    <div>
      <SectionHeader
        title="Inquiries"
        sub="Track every inquiry you've sent and see exactly where it stands."
        action={
          <Link href="/app/marketplace">
            <Button size="sm" variant="ghost">
              Find a dog
            </Button>
          </Link>
        }
      />

      {ent?.hasBreeder && (
        <Card
          style={{
            padding: 14,
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <InboxIcon size={20} color={T.cyan} />
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              Inquiries buyers sent you
              {incomingOpen ? ` · ${incomingOpen} need a reply` : ""}
            </div>
            <div style={{ color: T.muted, fontSize: 12 }}>
              Review, ask for details, approve, reserve, or decline from one pipeline.
            </div>
          </div>
          <Link href="/app/breeder-center?tab=inbox">
            <Button size="sm" variant="cyan">
              Open pipeline
            </Button>
          </Link>
        </Card>
      )}

      {loading && !sent && <Spinner size={26} />}

      {sent && sent.length === 0 && (
        <EmptyState
          icon={<InboxIcon size={48} />}
          title="No inquiries yet"
          hint="When you're serious about a dog or litter, send an inquiry from the listing, the dog profile, or the breeder's page. You'll be able to follow its status here."
          action={
            <Link href="/app/marketplace">
              <Button variant="cyan" size="sm">
                Browse the marketplace
              </Button>
            </Link>
          }
        />
      )}

      {open.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <h2 style={{ fontSize: 14, fontWeight: 700, color: T.muted, marginBottom: 8 }}>
            IN PROGRESS ({open.length})
          </h2>
          {open.map((i) => (
            <InquiryCard key={i.id} item={i} onWithdraw={withdraw} busy={busyId === i.id} />
          ))}
        </div>
      )}

      {closed.length > 0 && (
        <div>
          <h2 style={{ fontSize: 14, fontWeight: 700, color: T.muted, marginBottom: 8 }}>
            CLOSED ({closed.length})
          </h2>
          {closed.map((i) => (
            <InquiryCard key={i.id} item={i} onWithdraw={withdraw} busy={busyId === i.id} />
          ))}
        </div>
      )}

      {toast && <ToastBanner message={toast} />}
    </div>
  );
}

function InquiryCard({
  item,
  onWithdraw,
  busy,
}: {
  item: InquiryItem;
  onWithdraw: (id: string) => void;
  busy: boolean;
}) {
  const status = item.status as MarketplaceInquiryStatus;
  const canWithdraw = status === "new" || status === "reviewing" || status === "contacted";
  return (
    <Card style={{ padding: 16, marginBottom: 10 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700, fontSize: 15 }}>{item.subjectLabel}</span>
            <Badge variant={STATUS_VARIANT[status]}>
              {MARKETPLACE_INQUIRY_STATUS_LABELS[status] ?? status}
            </Badge>
          </div>
          <div style={{ color: T.muted, fontSize: 12.5, marginTop: 3 }}>
            {item.breeder ? (
              <Link href={`/users/${item.breeder.id}`} style={{ color: T.cyan, textDecoration: "none" }}>
                {item.breeder.kennel_name ?? item.breeder.display_name}
              </Link>
            ) : (
              "Breeder"
            )}
            {" · sent "}
            {timeAgo(item.created_at)}
            {item.responded_at ? ` · breeder replied ${timeAgo(item.responded_at)}` : ""}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {item.subjectHref && (
            <Link href={item.subjectHref}>
              <Button size="sm" variant="ghost">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <PawPrint size={13} /> View
                </span>
              </Button>
            </Link>
          )}
          {item.conversation_id && (
            <Link href={`/app/messages?id=${item.conversation_id}`}>
              <Button size="sm" variant="cyan">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <MessageCircle size={13} /> Message
                </span>
              </Button>
            </Link>
          )}
          {canWithdraw && (
            <Button size="sm" variant="ghost" onClick={() => onWithdraw(item.id)} disabled={busy}>
              {busy ? "…" : "Withdraw"}
            </Button>
          )}
        </div>
      </div>

      <p
        style={{
          color: T.muted,
          fontSize: 13,
          lineHeight: 1.6,
          marginTop: 10,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
        }}
      >
        {item.message}
      </p>

      {item.breeder_note && (
        <div
          style={{
            marginTop: 10,
            padding: "10px 12px",
            borderRadius: 10,
            background: T.surface,
            border: `1px solid ${T.border}`,
            fontSize: 13,
          }}
        >
          <strong style={{ color: T.cyan, fontSize: 12 }}>Breeder note</strong>
          <div style={{ marginTop: 3, whiteSpace: "pre-wrap" }}>{item.breeder_note}</div>
        </div>
      )}

      {status === "approved" && (
        <p style={{ color: T.green, fontSize: 12.5, marginTop: 10 }}>
          Approved — message the breeder to arrange the next step.
        </p>
      )}
      {status === "declined" && (
        <p style={{ color: T.muted, fontSize: 12.5, marginTop: 10 }}>
          This breeder declined. Other breeders with the same breed may have availability.
        </p>
      )}
    </Card>
  );
}
