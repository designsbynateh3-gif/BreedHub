import { NextResponse } from "next/server";
import { startConversationWithMessage } from "@/lib/messaging";

export const runtime = "nodejs";

/**
 * "Message this member / ask about this listing."
 *
 * Delegates to the shared resolver so the website and every mobile app create
 * the SAME conversation for the same (people, listing, dog) context. The route
 * no longer uses the service role, no longer scans conversations itself, and no
 * longer writes its own notification (the database trigger owns that).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    recipientId?: string;
    text?: string;
    contextType?: string | null;
    contextId?: string | null;
  };

  const result = await startConversationWithMessage(request, body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.data);
}
