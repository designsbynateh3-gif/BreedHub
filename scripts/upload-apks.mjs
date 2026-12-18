#!/usr/bin/env node
/**
 * Upload the BreedHub release APKs to Supabase Storage so the website can
 * offer them as downloads (see /download on the site).
 *
 * ⚠ NOT USABLE on the current Supabase plan: a single object is capped at
 * 50 MB, so the ~100 MB release APKs are rejected ("The object exceeded the
 * maximum allowed size"). The /download page therefore serves the APKs from
 * the Dropbox links in apps/web/src/lib/app-downloads.ts.
 *
 * Run this only after the project's plan allows larger objects — or point the
 * page elsewhere with NEXT_PUBLIC_APK_BASE. The script recreates the public
 * `downloads` bucket on demand, so nothing else needs changing.
 *
 *   node scripts/upload-apks.mjs            # BUYER + BREEDER + AMBASSADOR
 *   node scripts/upload-apks.mjs BREEDER    # one variant
 *
 * The APKs land in a public bucket named `downloads` (created on first run)
 * and are served anonymously from the Supabase CDN:
 *
 *   https://<project>.supabase.co/storage/v1/object/public/downloads/<file>
 *
 * The website builds those URLs from NEXT_PUBLIC_SUPABASE_URL — no extra
 * configuration needed.
 *
 * Credentials come from apps/web/.env.local:
 *   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * The Admin APK is intentionally NOT uploaded: it is a platform-operations
 * tool distributed directly to administrators, never listed on the website.
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENV_FILE = resolve(ROOT, "apps/web/.env.local");

// variant -> { source APK, upload path }
const VARIANTS = {
  BUYER: { src: "BreedHub-Buyer-release.apk", path: "breedhub-buyer.apk" },
  BREEDER: { src: "BreedHub-Breeder-release.apk", path: "breedhub-breeder.apk" },
  AMBASSADOR: { src: "BreedHub-Ambassador-release.apk", path: "breedhub-ambassador.apk" },
};

function loadEnv(file) {
  const out = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

const env = loadEnv(ENV_FILE);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error(`ERROR: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in ${ENV_FILE}`);
  process.exit(1);
}

const wanted = process.argv.slice(2);
const order = wanted.length > 0 ? wanted.map((v) => v.toUpperCase()) : Object.keys(VARIANTS);
for (const v of order) {
  if (!VARIANTS[v]) {
    console.error(`ERROR: unknown variant '${v}' (expected ${Object.keys(VARIANTS).join("|")})`);
    process.exit(1);
  }
}

const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

// Ensure the bucket exists and is public.
const { data: buckets } = await sb.storage.listBuckets();
if (!buckets?.some((b) => b.name === "downloads")) {
  const { error: createErr } = await sb.storage.createBucket("downloads", {
    public: true,
  });
  if (createErr) {
    console.error("ERROR creating 'downloads' bucket:", createErr.message);
    process.exit(1);
  }
  console.log("created bucket: downloads (public)");
} else {
  console.log("bucket 'downloads' exists (public read via CDN)");
}

for (const v of order) {
  const { src, path } = VARIANTS[v];
  const local = resolve(ROOT, src);
  const bytes = readFileSync(local);
  console.log(`uploading ${src} (${(bytes.length / 1024 / 1024).toFixed(1)} MB) → downloads/${path}`);

  const { error } = await sb.storage.from("downloads").upload(path, bytes, {
    contentType: "application/vnd.android.package-archive",
    upsert: true,
    cacheControl: "3600",
  });
  if (error) {
    console.error(`ERROR uploading ${src}:`, error.message);
    process.exit(1);
  }
  console.log(`  ✓ ${url}/storage/v1/object/public/downloads/${path}`);
}

console.log("Done. Point the /download page at the storage URLs (it builds them automatically).");