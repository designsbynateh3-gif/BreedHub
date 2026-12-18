import { NextResponse } from "next/server";
import { startConversationWithMessage } from "@/lib/messaging";

export const runtime = "nodejs";

/**
 * Mobile fallback path for starting a conversation.
 *
 * The mobile app calls `ensure_conversation` directly first; when that is
 * unavailable it falls back to this route. It used to reimplement the lookup
 * with its own (different) matching rules and could create a duplicate thread —
 * it now runs the identical shared resolver as `/api/messages`.
 */

function cors(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin ?? "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
  };
}

export async function OPTIONS(request: Request) {
  return NextResponse.json({}, { headers: cors(request.headers.get("origin")) });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const body = (await request.json().catch(() => ({}))) as {
    recipientId?: string;
    text?: string;
    contextType?: string | null;
    contextId?: string | null;
  };

  const result = await startConversationWithMessage(request, body);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status, headers: cors(origin) },
    );
  }
  return NextResponse.json(result.data, { headers: cors(origin) });
}
