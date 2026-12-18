import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import { parseReferralToken } from "@breedhub/shared";

/**
 * Referral deep-link capture.
 *
 * A Breeder or Ambassador shares a link. On mobile it can arrive as:
 *   • the app scheme       — breedhubbuyer://join?ref=DESTINYW-FREE1M
 *   • the deployment's web URL — <web origin>/join?ref=DESTINYW-FREE1M
 *   • the web URL that opens the app (universal / app link)
 *
 * The web origin is whatever the build was configured with (`webBaseUrl()` in
 * @breedhub/shared) — never a hardcoded domain, because a link pointing at a
 * domain the platform does not serve breaks attribution silently.
 *
 * The token is captured once, persisted, and replayed against
 * `/api/auth/entitlements` when the account is created — including when signup
 * requires email confirmation first, because the token survives until it is
 * successfully attributed. Attribution itself is server-side, so a client can
 * neither forge it nor apply a code twice.
 */

const STORAGE_KEY = "breedhub:referral-token";
const PROVISIONED_PREFIX = "breedhub:provisioned:";

/** Pull a valid referral token out of any inbound URL. */
export function referralTokenFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    // `parse` handles both custom schemes and https URLs.
    const parsed = Linking.parse(url);
    const raw = parsed.queryParams?.ref;
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== "string") return null;
    // Reject anything that isn't shaped like a referral token before storing it.
    return parseReferralToken(value) ? value : null;
  } catch {
    return null;
  }
}

/** Persist a captured token so it survives the signup flow. */
export async function storeReferralToken(token: string): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, token);
  } catch {
    // Storage failures must never block signup; attribution is best-effort here
    // and remains authoritative server-side.
  }
}

export async function getStoredReferralToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function clearStoredReferralToken(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function isAccountProvisioned(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(PROVISIONED_PREFIX + userId)) === "1";
  } catch {
    return false;
  }
}

export async function markAccountProvisioned(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(PROVISIONED_PREFIX + userId, "1");
  } catch {
    // ignore
  }
}

/**
 * Capture the referral from the URL that launched the app, plus any URL the app
 * receives while it is running. Returns the token if one was found.
 */
export async function captureInitialReferral(): Promise<string | null> {
  const fromLaunch = referralTokenFromUrl(await Linking.getInitialURL().catch(() => null));
  if (fromLaunch) {
    await storeReferralToken(fromLaunch);
    return fromLaunch;
  }
  return null;
}

/** Subscribe to incoming deep links. Returns an unsubscribe function. */
export function watchReferralLinks(onToken: (token: string) => void): () => void {
  const sub = Linking.addEventListener("url", ({ url }) => {
    const token = referralTokenFromUrl(url);
    if (token) {
      void storeReferralToken(token);
      onToken(token);
    }
  });
  return () => sub.remove();
}
