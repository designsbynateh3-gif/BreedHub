import { NextResponse } from "next/server";
import { getSupabaseAdminServer } from "@/lib/supabase-server";
import { normalizeCode } from "@breedhub/shared";

/**
 * Public: resolves a referral token to friendly ambassador info for landing pages.
 * Read-only — attribution happens server-side at signup.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const ref = normalizeCode(searchParams.get("ref") ?? "");
  if (!ref) return NextResponse.json({ found: false });

  const admin = getSupabaseAdminServer();
  const token = ref.endsWith("-FREE1M") ? ref.slice(0, -"-FREE1M".length) : ref;

  // `active` must be filtered here too: a revoked code still existing in the
  // table would otherwise render a friendly "you were invited" landing page that
  // silently fails to attribute at signup.
  const { data } = await admin
    .from("referral_codes")
    .select("code, kind, ambassador:profiles!referral_codes_user_id_fkey(display_name, handle, avatar_url)")
    .ilike("code", token)
    .eq("active", true)
    .limit(1);

  if (!data || data.length === 0) return NextResponse.json({ found: false });

  return NextResponse.json({
    found: true,
    kind: ref.endsWith("-FREE1M") ? "promo" : "standard",
    ambassador: data[0].ambassador,
  });
}