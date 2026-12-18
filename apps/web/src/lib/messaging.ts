import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServer } from "./supabase-server";
import { authenticateRequest } from "./server-auth";
import type { Database } from "@breedhub/shared";

/**
 * One conversation resolver for every client.
 *
 * The website route and the mobile route used to implement "find or create the
 * conversation" differently — the web version matched only on `context_type`
 * and scanned the 50 oldest conversations, the mobile version called
 * `ensure_conversation` (which matches on `context_type` AND `context_id`).
 * Contacting the same breeder from the website and then from the app produced
 * two threads for one person, which is exactly the "one unified inbox" property
 * BreedHub promises.
 *
 * Both routes now call `ensure_conversation` with a client scoped to the
 * CALLER's own credentials, so PostgreSQL authorizes the write with the real
 * user identity (auth.uid()) instead of the service role.
 */

export type ScopedClient = SupabaseClient<Database>;

const VALID_CONTEXT_TYPES = new Set(["listing", "dog", "breeding_inquiry", "general"]);

export interface StartedConversation {
  conversationId: string;
  messageId?: string;
}

export type StartConversationResult =
  | { ok: true; data: StartedConversation }
  | { ok: false; status: number; error: string };

/**
 * Resolve a Supabase client bound to the caller's credentials: the web session
 * cookie, or a mobile Bearer access token. Never the service role — a message
 * must be authorized by RLS as the signed-in user.
 */
export async function getRequestScopedClient(request: Request): Promise<ScopedClient | null> {
  const auth = request.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    if (!token) return null;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return null;
    return createClient<Database>(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  try {
    return await getSupabaseServer();
  } catch {
    return null;
  }
}

function friendlyError(message: string | undefined): string {
  switch (message) {
    case "invalid_recipient":
      return "You cannot message yourself.";
    case "recipient_not_found":
      return "That member no longer exists.";
    case "not_authenticated":
      return "Please sign in again.";
    default:
      return "Could not start a conversation.";
  }
}

/**
 * Find-or-create the canonical conversation with `recipientId` and, when text
 * is supplied, post the first message into it.
 *
 * A notification is NOT created here: `trg_notify_message` already notifies the
 * other participants on insert. Creating one here as well is what produced two
 * notifications for every message sent from a listing page.
 */
export async function startConversationWithMessage(
  request: Request,
  input: {
    recipientId?: string | null;
    text?: string | null;
    contextType?: string | null;
    contextId?: string | null;
  },
): Promise<StartConversationResult> {
  const identity = await authenticateRequest(request);
  if (!identity) return { ok: false, status: 401, error: "Unauthenticated" };

  const recipientId = input.recipientId?.trim();
  if (!recipientId) return { ok: false, status: 400, error: "recipientId is required." };
  if (recipientId === identity.userId) {
    return { ok: false, status: 400, error: "You cannot message yourself." };
  }

  const text = input.text?.trim() ?? "";
  const contextType =
    input.contextType && VALID_CONTEXT_TYPES.has(input.contextType) ? input.contextType : "general";

  const client = await getRequestScopedClient(request);
  if (!client) return { ok: false, status: 401, error: "Unauthenticated" };

  const { data: conversationId, error } = await client.rpc("ensure_conversation", {
    p_recipient: recipientId,
    p_context_type: contextType,
    p_context_id: input.contextId ?? null,
  });

  if (error || !conversationId) {
    return { ok: false, status: 400, error: friendlyError(error?.message) };
  }

  let messageId: string | undefined;
  if (text) {
    const { data, error: insertError } = await client
      .from("messages")
      .insert({
        conversation_id: conversationId,
        sender_id: identity.userId,
        text,
        status: "sent",
      })
      .select("id")
      .single();
    if (insertError) {
      return { ok: false, status: 403, error: "You cannot send messages in this conversation." };
    }
    messageId = data?.id;
  }

  return { ok: true, data: { conversationId, messageId } };
}
