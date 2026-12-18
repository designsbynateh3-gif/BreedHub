"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Modal, Input, Textarea, Button, useToast, ToastBanner } from "@breedhub/ui";
import { useAuthUser } from "@/lib/hooks";

/**
 * The buyer → breeder inquiry flow.
 *
 * Replaces "start a chat and hope": the buyer expresses structured interest in
 * a listing, dog, or litter, the inquiry lands in the breeder's pipeline, and
 * the buyer can watch its status. The database links the inquiry to the
 * canonical conversation for that context, so the breeder can continue in the
 * same thread — no duplicate inbox.
 *
 * Everything authoritative happens server-side: `status` is forced to 'new' by
 * RLS, `responded_at` is set by the database, and `conversation_id` is assigned
 * by the trigger. The client only supplies what the buyer actually typed.
 */
export default function InquiryDialog({
  open,
  onClose,
  breederId,
  breederName,
  listingId = null,
  dogId = null,
  litterId = null,
  subjectLabel,
  defaultMessage,
}: {
  open: boolean;
  onClose: () => void;
  breederId: string;
  breederName?: string | null;
  listingId?: string | null;
  dogId?: string | null;
  litterId?: string | null;
  /** What the inquiry is about, e.g. the listing title or dog name. */
  subjectLabel: string;
  defaultMessage?: string;
}) {
  const { user } = useAuthUser();
  const { toast, show } = useToast();
  const [message, setMessage] = useState(defaultMessage ?? "");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<{ conversationId: string | null } | null>(null);

  // Reset for each new subject so a draft never leaks between dogs.
  useEffect(() => {
    if (open) {
      setMessage(defaultMessage ?? "");
      setPhone("");
      setError(null);
      setSentTo(null);
    }
  }, [open, defaultMessage, subjectLabel]);

  const submit = async () => {
    if (!user) {
      show("Sign in to send an inquiry.");
      return;
    }
    const text = message.trim();
    if (text.length < 10) {
      setError("Add a little more detail so the breeder can respond usefully (at least 10 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const client = getSupabaseBrowser();
      const { data, error: err } = await client
        .from("marketplace_inquiries")
        .insert({
          buyer_id: user.id,
          breeder_id: breederId,
          listing_id: listingId,
          dog_id: dogId,
          litter_id: litterId,
          message: text,
          phone: phone.trim() || null,
        })
        .select("id, conversation_id")
        .single();
      if (err) throw new Error(err.message);
      setSentTo({ conversationId: data?.conversation_id ?? null });
    } catch (e) {
      setError((e as Error).message || "Could not send your inquiry. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal open={open} onClose={onClose} maxWidth={520}>
        <div style={{ padding: 20 }}>
          {sentTo ? (
            <div>
              <div style={{ fontSize: 34, marginBottom: 8 }}>✅</div>
              <h3 className="font-display" style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>
                Inquiry sent
              </h3>
              <p style={{ color: T.muted, fontSize: 13.5, lineHeight: 1.6, marginBottom: 16 }}>
                {breederName ?? "The breeder"} has{" "}
                <strong style={{ color: T.text }}>&ldquo;{subjectLabel}&rdquo;</strong> in their pipeline and can
                review, ask for details, or approve. You&apos;ll get a notification as soon as the status
                changes, and you can track it any time under Inquiries.
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Link href="/app/inquiries">
                  <Button variant="cyan" size="sm">
                    Track my inquiries
                  </Button>
                </Link>
                {sentTo.conversationId && (
                  <Link href={`/app/messages?id=${sentTo.conversationId}`}>
                    <Button variant="ghost" size="sm">
                      Open conversation
                    </Button>
                  </Link>
                )}
                <Button variant="ghost" size="sm" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <h3 className="font-display" style={{ fontSize: 19, fontWeight: 700, marginBottom: 4 }}>
                Send an inquiry
              </h3>
              <p style={{ color: T.muted, fontSize: 13, marginBottom: 16 }}>
                About <strong style={{ color: T.text }}>{subjectLabel}</strong>
                {breederName ? ` · ${breederName}` : ""}
              </p>

              <label className="field" htmlFor="inquiry-message">
                Your message
              </label>
              <Textarea
                id="inquiry-message"
                rows={5}
                placeholder="Tell the breeder what you're looking for: deposit timing, pickup or transport, home and experience, how you'll care for the dog, and any questions about health testing or registration."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />

              <div style={{ marginTop: 12 }}>
                <label className="field" htmlFor="inquiry-phone">
                  Best phone number (optional)
                </label>
                <Input
                  id="inquiry-phone"
                  type="tel"
                  placeholder="So the breeder can reach you about a visit or pickup"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              {error && (
                <p style={{ color: T.rose, fontSize: 12.5, marginTop: 12 }} role="alert">
                  {error}
                </p>
              )}

              <p style={{ color: T.muted, fontSize: 11.5, lineHeight: 1.6, marginTop: 14 }}>
                BreedHub is a marketplace and discovery platform, not a veterinary service. Always verify
                health testing, registration, and the breeder&apos;s practices directly before committing.
              </p>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
                <Button variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
                <Button variant="cyan" onClick={submit} disabled={busy || !user}>
                  {busy ? "Sending…" : user ? "Send inquiry" : "Sign in to inquire"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>
      {toast && <ToastBanner message={toast} />}
    </>
  );
}
