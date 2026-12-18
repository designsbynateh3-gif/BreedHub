/**
 * App-download catalog and URL builder for the /download page.
 *
 * APKs are large binaries, so they are hosted in object storage rather than
 * bundled with the website. The base URL is configurable so the same page
 * works against any host:
 *
 *   1. NEXT_PUBLIC_APK_BASE — explicit override (e.g. a Cloudflare R2 public
 *      URL or a CDN). Defaults are used when it is unset.
 *   2. Next: the Supabase public `downloads` bucket
 *      (https://<ref>.supabase.co/storage/v1/object/public/downloads).
 *      Requires a plan that allows objects larger than 50 MB.
 *   3. Fallback: same-origin `/downloads` (for local dev / hosts with no
 *      per-file limits).
 *
 * Two apps are intentionally absent. The Admin app is a platform-operations
 * tool distributed directly to administrators. The Ambassador app belongs to a
 * single person — BreedHub does not run an Ambassador program members can join,
 * so there is no public listing, invitation flow, or application for it.
 */

export interface AppDownload {
  id: "buyer" | "breeder";
  /** Package id baked into the APK build (see scripts/build-apks.sh). */
  packageName: string;
  /** Filename inside the storage bucket / download directory. */
  file: string;
  name: string;
  tagline: string;
  features: string[];
  accent: "cyan" | "gold";
}

export const APP_DOWNLOADS: AppDownload[] = [
  {
    id: "buyer",
    packageName: "com.breedhub.buyer",
    file: "breedhub-buyer.apk",
    name: "BreedHub Buyer",
    tagline: "Discover the right dog, from the right breeder.",
    features: [
      "Visual Discover feed for dogs, breeds, breeders, and litters",
      "Powerful search with dog-specific filters",
      "Save dogs and breeders, follow kennels you love",
      "Inquire, message, and reserve in one place",
    ],
    accent: "cyan",
  },
  {
    id: "breeder",
    packageName: "com.breedhub.breeder",
    file: "breedhub-breeder.apk",
    name: "BreedHub Breeder",
    tagline: "Run your kennel as a business, from your pocket.",
    features: [
      "Manage dogs, health records, pedigrees, and litters",
      "Publish marketplace listings with clear availability states",
      "A real buyer-inquiry pipeline with status tracking",
      "Analytics, referrals, and your full breeder storefront",
    ],
    accent: "gold",
  },
];

export function downloadsBase(): string {
  const custom = process.env.NEXT_PUBLIC_APK_BASE?.replace(/\/+$/, "");
  if (custom) return custom;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  if (supabaseUrl) return `${supabaseUrl}/storage/v1/object/public/downloads`;
  return "/downloads";
}

/**
 * Permanent per-app direct URLs (e.g. Dropbox shared links). When a link is
 * provided here it wins over the derived default. Env-var overrides (which
 * take precedence over everything) are intended for per-deployment URLs:
 *   NEXT_PUBLIC_APK_URL_BUYER / NEXT_PUBLIC_APK_URL_BREEDER
 */
const PERMANENT_URLS: Partial<Record<AppDownload["id"], string>> = {
  buyer: "https://www.dropbox.com/scl/fi/5q43b2kuitw0dcu97gc9d/BreedHub-Buyer-release.apk?rlkey=vct003tegeao64ubmneyfjlpq&st=jh0o63up&dl=1",
  breeder: "https://www.dropbox.com/scl/fi/jy407w84wm83wdblozdaf/BreedHub-Breeder-release.apk?rlkey=ta5pl4ytcnxrbvl5i1voalusm&st=wnfohz2z&dl=1",
};

function explicitUrl(app: AppDownload): string | null {
  const fromEnv = process.env[`NEXT_PUBLIC_APK_URL_${app.id.toUpperCase()}`]?.trim();
  if (fromEnv) return fromEnv;
  const permanent = PERMANENT_URLS[app.id]?.trim();
  return permanent || null;
}

/**
 * Whether this app has a real, working download URL. A card without one renders
 * a disabled "link coming soon" state rather than a dead button — the derived
 * Supabase path cannot hold a ~100 MB APK on the current storage plan.
 */
export function isAppAvailable(app: AppDownload): boolean {
  return explicitUrl(app) !== null || Boolean(process.env.NEXT_PUBLIC_APK_BASE?.trim());
}

export function apkUrl(app: AppDownload): string {
  return explicitUrl(app) ?? `${downloadsBase()}/${app.file}`;
}