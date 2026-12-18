export function cn(...parts: Array<string | null | false | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function formatMoney(cents: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
  }
}

export function centsFromString(value: string): number {
  const n = parseFloat(value);
  if (isNaN(n) || n < 0) return 0;
  return Math.round(n * 100);
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function timeAgo(date: string | Date): string {
  const d = date instanceof Date ? date : new Date(date);
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.floor(months / 12)}y`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/['"]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

export function generateHandle(name: string): string {
  const base = slugify(name).replace(/-/g, "");
  return base.slice(0, 20) || `user${Math.floor(Math.random() * 9000 + 1000)}`;
}

export function randomCode(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const arr = new Uint8Array(length);
  try {
    crypto.getRandomValues(arr);
  } catch {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  for (let i = 0; i < length; i++) out += chars[arr[i] % chars.length];
  return out;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), max);
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function isStrongPassword(value: string): boolean {
  return value.length >= 8;
}

export function ageFromBirthDate(birthDate: string): string {
  const birth = new Date(birthDate);
  if (isNaN(birth.getTime())) return "—";
  const now = new Date();
  let months =
    (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
  if (months < 1) {
    const days = Math.floor((now.getTime() - birth.getTime()) / 86400000);
    return `${Math.max(days, 0)} days old`;
  }
  if (months < 12) return `${months} months old`;
  const years = Math.floor(months / 12);
  months = months % 12;
  return months ? `${years} yr ${months} mo` : `${years} years old`;
}

export function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function jsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Discovery personalization helpers.
 *
 * A user's onboarding interests are free-text breed names (lower-cased and
 * de-duplicated by the database). Matching is intentionally forgiving —
 * "French Bulldog" and "french bulldog" are the same interest, and a breeder
 * writing "Frenchies" still surfaces for someone interested in Frenchies — but
 * it is never fuzzy to the point of inventing relevance. Both the website and
 * every mobile app use THESE functions so "For you" means the same thing
 * everywhere.
 */
export function normalizeInterest(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeInterests(values: Array<string | null | undefined> | null | undefined): string[] {
  if (!values) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const v = normalizeInterest(raw);
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

/**
 * Does a dog/breed/listing match any of the user's interests?
 * Pass every breed-ish string you have for the entity (breed name, breed text,
 * slug, primary breeds) — one match is enough.
 */
export function matchesInterests(
  interests: readonly string[] | null | undefined,
  ...candidates: Array<string | null | undefined>
): boolean {
  if (!interests || interests.length === 0) return false;
  const haystack = candidates
    .map((c) => normalizeInterest(c))
    .filter(Boolean)
    .join(" | ");
  if (!haystack) return false;
  return interests.some((raw) => {
    const interest = normalizeInterest(raw);
    if (!interest) return false;
    if (haystack.includes(interest)) return true;
    // Match on the distinctive final word ("bulldog", "retriever", "corgi") so
    // "Poodle" still matches "Standard Poodle" and vice-versa.
    const token = interest.split(" ").pop() ?? "";
    return token.length >= 4 && haystack.includes(token);
  });
}

/**
 * Sort helper: items matching the user's interests float to the top while
 * preserving the incoming order otherwise. Returns a NEW array.
 */
export function rankByInterests<T>(
  items: readonly T[],
  interests: readonly string[] | null | undefined,
  candidates: (item: T) => Array<string | null | undefined>,
): T[] {
  if (!interests || interests.length === 0) return [...items];
  const matched: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    if (matchesInterests(interests, ...candidates(item))) matched.push(item);
    else rest.push(item);
  }
  return [...matched, ...rest];
}

export function isImageType(type: string): boolean {
  return type.startsWith("image/");
}

export function isVideoType(type: string): boolean {
  return type.startsWith("video/");
}