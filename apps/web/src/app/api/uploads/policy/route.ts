import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/server-auth";
import { getSupabaseAdminServer } from "@/lib/supabase-server";
import { createClient } from "@supabase/supabase-js";
import { STORAGE_BUCKETS, ALLOWED_IMAGE_TYPES, ALLOWED_VIDEO_TYPES, ALLOWED_GLB_TYPES, ALLOWED_DOC_TYPES } from "@breedhub/shared";

const ALLOWED = [...ALLOWED_IMAGE_TYPES, ...ALLOWED_VIDEO_TYPES, ...ALLOWED_GLB_TYPES, ...ALLOWED_DOC_TYPES];

export const runtime = "nodejs";

/**
 * Issues signed upload URLs for BreedHub storage buckets. Accepts the web
 * session cookie OR a Bearer access token so every BreedHub client (website,
 * Buyer, Breeder, Ambassador, Admin apps) can upload against the same
 * account. Authorization is always the token/cookie identity — never the
 * calling application.
 */
async function authenticate(request: Request): Promise<{ userId: string } | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
      { global: { headers: { Authorization: token } } },
    );
    const { data } = await client.auth.getUser();
    if (data?.user) return { userId: data.user.id };
    return null;
  }
  try {
    const ctx = await getAuthenticatedContext();
    return { userId: ctx.userId };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = auth.userId;
  const body = (await request.json().catch(() => ({}))) as {
    bucket?: string;
    filename?: string;
    contentType?: string;
  };

  if (!body.bucket || !body.filename || !body.contentType) {
    return NextResponse.json({ error: "bucket, filename, and contentType are required." }, { status: 400 });
  }

  if (!(Object.values(STORAGE_BUCKETS) as string[]).includes(body.bucket)) {
    return NextResponse.json({ error: "Invalid bucket." }, { status: 400 });
  }

  if (!ALLOWED.includes(body.contentType)) {
    return NextResponse.json({ error: "File type not allowed." }, { status: 400 });
  }

  const safeName = body.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  const path = `${userId}/${Date.now()}-${safeName}`;

  const admin = getSupabaseAdminServer();
  const { data, error } = await admin.storage.from(body.bucket).createSignedUploadUrl(path);

  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? "Could not generate upload URL." }, { status: 500 });
  }

  return NextResponse.json({
    bucket: body.bucket,
    path,
    token: data.token,
    signedUrl: data.signedUrl,
  });
}