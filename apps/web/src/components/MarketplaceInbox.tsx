"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Card, Badge, Button, Chip, Select, Textarea, EmptyState, Spinner, useToast, ToastBanner } from "@breedhub/ui";
import { Inbox as InboxIcon, MessageCircle, PawPrint } from "lucide-react";
import { useQuery } from "@/lib/hooks";
import {
  BREEDER_SETTABLE_INQUIRY_STATUSES,
  MARKETPLACE_INQUIRY_STATUS_LABELS,
  OPEN_INQUIRY_STATUSES,
  timeAgo,
} from "@breedhub/shared";
import type { Database, MarketplaceInquiryStatus } from "@breedhub/shared";

type InquiryRow = Database["public"]["Tables"]["marketplace_inquiries"]["Row"];

interface InquiryItem extends InquiryRow {
  buyer: { id: string; display_name: string; handle: string; avatar_url: string | null } | null;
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

type FilterId = "action" | "all" | MarketplaceInquiryStatus;

/**
 * The breeder's buyer-inquiry pipeline.
 *
 * Buyers submit inquiries from listings, dog profiles, litter pages, and the
 * breeder's own storefront. They all land here, where the breeder moves each
 * one through the pipeline. Status and the response timestamp are enforced
 * server-side (`guard_marketplace_inquiry_update`), so the buyer always sees
 * the truth, and the buyer is notified on every change by a database trigger.
 */
export default function MarketplaceInbox({ userId }: { userId: string }) {
  const { toast, show } = useToast();
  const [filter, setFilter] = useState<FilterId>("action");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: inquiries, loading, refresh } = useQuery<InquiryItem[]>(
    async (client) => {
      const { data: rows, error } = await client
        .from("marketplace_inquiries")
        .select("*")
        .eq("breeder_id", userId)
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) throw new Error(error.message);
      const list = rows ?? [];
      if (!list.length) return [];

      const buyerIds = [...new Set(list.map((i) => i.buyer_id))];
      const listingIds = [...new Set(list.map((i) => i.listing_id).filter(Boolean))] as string[];
      const dogIds = [...new Set(list.map((i) => i.dog_id).filter(Boolean))] as string[];

      const [buyers, listings, dogs] = await Promise.all([
        client.from("profiles").select("id, display_name, handle, avatar_url").in("id", buyerIds),
        listingIds.length
          ? client.from("marketplace_listings").select("id, title").in("id", listingIds)
          : Promise.resolve({ data: [] as Array<{ id: string; title: string }> }),
        dogIds.length
          ? client.from("dogs").select("id, name").in("id", dogIds)
          : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
      ]);

      const buyerById = new Map((buyers.data ?? []).map((b) => [b.id, b]));
      const listingById = new Map((listings.data ?? []).map((l) => [l.id, l.title]));
      const dogById = new Map((dogs.data ?? []).map((d) => [d.id, d.name]));

      return list.map((i) => {
        let subjectLabel = "General inquiry";
        let subjectHref: string | null = null;
        if (i.listing_id) {
          subjectLabel = listingById.get(i.listing_id) ?? "A listing";
          subjectHref = `/listings/${i.listing_id}`;
        } else if (i.dog_id) {
          subjectLabel = dogById.get(i.dog_id) ?? "A dog";
          subjectHref = `/dogs/${i.dog_id}`;
        } else if (i.litter_id) {
          subjectLabel = "A litter";
        }
        return { ...i, buyer: buyerById.get(i.buyer_id) ?? null, subjectLabel, subjectHref };
      });
    },
    [userId],
  );

  const counts = useMemo(() => {
    const all = inquiries ?? [];
    return {
      action: all.filter((i) => OPEN_INQUIRY_STATUSES.includes(i.status as MarketplaceInquiryStatus)).length,
      all: all.length,
    };
  }, [inquiries]);

  const visible = useMemo(() => {
    const all = inquiries ?? [];
    if (filter === "all") return all;
    if (filter === "action") {
      return all.filter((i) => OPEN_INQUIRY_STATUSES.includes(i.status as MarketplaceInquiryStatus));
    }
    return all.filter((i) => i.status === filter);
  }, [inquiries, filter]);

  const update = async (
    id: string,
    values: { status?: MarketplaceInquiryStatus; breeder_note?: string | null },
  ) => {
    setBusyId(id);
    try {
      const client = getSupabaseBrowser();
      const { error } = await client
        .from("marketplace_inquiries")
        .update(values)
        .eq("id", id)
        .eq("breeder_id", userId);
      if (error) throw new Error(error.message);
      show(values.status ? `Marked ${MARKETPLACE_INQUIRY_STATUS_LABELS[values.status]}` : "Note saved");
      refresh();
    } catch (e) {
      show((e as Error).message || "Could not update that inquiry.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <InboxIcon size={18} color={T.cyan} />
        <h2 style={{ fontSize: 17, fontWeight: 700 }}>Buyer inquiries</h2>
        {counts.action > 0 && <Badge variant="gold">{counts.action} need a reply</Badge>}
      </div>
      <p style={{ color: T.muted, fontSize: 12.5, marginBottom: 12 }}>
        Buyers asking about your listings, dogs, and litters. Move each one along and the buyer is notified
        automatically.
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <Chip active={filter === "action"} onClick={() => setFilter("action")}>
          Needs action ({counts.action})
        </Chip>
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>
          All ({counts.all})
        </Chip>
        {(["approved", "reserved", "declined", "completed"] as MarketplaceInquiryStatus[]).map((s) => (
          <Chip key={s} active={filter === s} onClick={() => setFilter(s)}>
            {MARKETPLACE_INQUIRY_STATUS_LABELS[s]}
          </Chip>
        ))}
      </div>

      {loading && !inquiries && <Spinner size={24} />}

      {inquiries && inquiries.length === 0 && (
        <EmptyState
          icon={<InboxIcon size={48} />}
          title="No buyer inquiries yet"
          hint="Publish a listing or make a dog available and buyer inquiries will arrive here."
        />
      )}

      {inquiries && inquiries.length > 0 && visible.length === 0 && (
        <EmptyState icon={<InboxIcon size={40} />} title="Nothing in this stage" hint="Try another filter." />
      )}

      {visible.map((i) => {
        const status = i.status as MarketplaceInquiryStatus;
        const noteValue = notes[i.id] ?? i.breeder_note ?? "";
        const noteDirty = noteValue !== (i.breeder_note ?? "");
        return (
          <Card key={i.id} style={{ padding: 16, marginBottom: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 200, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Link
                    href={i.buyer ? `/users/${i.buyer.id}` : "#"}
                    style={{ fontWeight: 700, fontSize: 15, color: T.text, textDecoration: "none" }}
                  >
                    {i.buyer?.display_name ?? "A buyer"}
                  </Link>
                  <Badge variant={STATUS_VARIANT[status]}>{MARKETPLACE_INQUIRY_STATUS_LABELS[status]}</Badge>
                </div>
                <div style={{ color: T.muted, fontSize: 12.5, marginTop: 3 }}>
                  About{" "}
                  {i.subjectHref ? (
                    <Link href={i.subjectHref} style={{ color: T.cyan, textDecoration: "none" }}>
                      {i.subjectLabel}
                    </Link>
                  ) : (
                    i.subjectLabel
                  )}
                  {" · "}
                  {timeAgo(i.created_at)}
                  {i.phone ? ` · ☎ ${i.phone}` : ""}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {i.conversation_id && (
                  <Link href={`/app/messages?id=${i.conversation_id}`}>
                    <Button size="sm" variant="cyan">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <MessageCircle size={13} /> Reply
                      </span>
                    </Button>
                  </Link>
                )}
                {i.subjectHref && (
                  <Link href={i.subjectHref}>
                    <Button size="sm" variant="ghost">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <PawPrint size={13} /> View
                      </span>
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            <p
              style={{
                fontSize: 13.5,
                lineHeight: 1.65,
                marginTop: 10,
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
              }}
            >
              {i.message}
            </p>

            <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
              <label style={{ fontSize: 12.5, color: T.muted }} htmlFor={`inq-status-${i.id}`}>
                Stage
              </label>
              <Select
                id={`inq-status-${i.id}`}
                value={status}
                disabled={busyId === i.id}
                onChange={(e) => void update(i.id, { status: e.target.value as MarketplaceInquiryStatus })}
                style={{ maxWidth: 190 }}
              >
                {BREEDER_SETTABLE_INQUIRY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {MARKETPLACE_INQUIRY_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
              {i.responded_at && (
                <span style={{ fontSize: 11.5, color: T.muted }}>
                  responded {timeAgo(i.responded_at)}
                </span>
              )}
            </div>

            <div style={{ marginTop: 10 }}>
              <Textarea
                rows={2}
                placeholder="Optional note the buyer will see (pickup windows, next steps, deposit info)…"
                value={noteValue}
                onChange={(e) => setNotes((n) => ({ ...n, [i.id]: e.target.value }))}
              />
              {noteDirty && (
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyId === i.id}
                    onClick={() => void update(i.id, { breeder_note: noteValue.trim() || null })}
                  >
                    Save note
                  </Button>
                </div>
              )}
            </div>
          </Card>
        );
      })}

      {toast && <ToastBanner message={toast} />}
    </div>
  );
}
