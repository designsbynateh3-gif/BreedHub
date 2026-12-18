import type { SectionId } from "@breedhub/shared";
import type { IconName } from "./icons";

/**
 * The mobile app build VARIANT (BUYER / BREEDER / AMBASSADOR / ADMIN) decides
 * the DEFAULT tab order and branding only. What a user can actually see and do
 * is decided by their backend entitlements (hasBreeder/hasAmbassador/hasAdmin),
 * enforced again by RLS on every request.
 */
export type Variant = "BUYER" | "BREEDER" | "AMBASSADOR" | "ADMIN";

export const VARIANT = (process.env.EXPO_PUBLIC_APP_VARIANT ?? "BUYER").toUpperCase() as Variant;

export interface EntitlementFlags {
  hasBreeder: boolean;
  hasAmbassador: boolean;
  hasAdmin: boolean;
}

/**
 * The complete tab set each variant offers, in priority order. Tabs whose
 * entitlement the account lacks are filtered out at render time — e.g. Juvie
 * in the AMBASSADOR build gets Home, Ambassador, Breeder, Marketplace,
 * Messages; a plain buyer in the same build gets the buyer tab set.
 */
const VARIANT_TABS: Record<Variant, Array<{ id: SectionId; label: string; icon: IconName; requires?: "breeder" | "ambassador" | "admin" }>> = {
  BUYER: [
    { id: "home", label: "Home", icon: "home" },
    { id: "discover", label: "Discover", icon: "compass" },
    { id: "marketplace", label: "Market", icon: "shopping-bag" },
    { id: "messages", label: "Chats", icon: "message-circle" },
    { id: "inquiries", label: "Inquiries", icon: "inbox" },
    { id: "saved", label: "Saved", icon: "bookmark", },
    { id: "breeds", label: "Breeds", icon: "dna" },
    { id: "notifications", label: "Alerts", icon: "bell" },
    { id: "breeder", label: "Breeder", icon: "trophy", requires: "breeder" },
    { id: "ambassador", label: "Refer", icon: "crown", requires: "ambassador" },
    { id: "admin", label: "Admin", icon: "shield-check", requires: "admin" },
    { id: "profile", label: "You", icon: "user" },
  ],
  // Chats sits inside the first five tabs: a breeder who cannot reach their
  // inbox from the tab bar would miss every buyer inquiry reply.
  BREEDER: [
    { id: "home", label: "Home", icon: "home" },
    { id: "breeder", label: "Breeder", icon: "trophy", requires: "breeder" },
    { id: "messages", label: "Chats", icon: "message-circle" },
    { id: "marketplace", label: "Market", icon: "shopping-bag" },
    { id: "breedmatch", label: "Match", icon: "heart-handshake", requires: "breeder" },
    { id: "inquiries", label: "Inquiries", icon: "inbox" },
    { id: "discover", label: "Discover", icon: "compass" },
    { id: "saved", label: "Saved", icon: "bookmark" },
    { id: "breeds", label: "Breeds", icon: "dna" },
    { id: "notifications", label: "Alerts", icon: "bell" },
    { id: "ambassador", label: "Refer", icon: "crown", requires: "ambassador" },
    { id: "admin", label: "Admin", icon: "shield-check", requires: "admin" },
    { id: "profile", label: "You", icon: "user" },
  ],
  AMBASSADOR: [
    { id: "home", label: "Home", icon: "home" },
    { id: "ambassador", label: "Refer", icon: "crown", requires: "ambassador" },
    { id: "breeder", label: "Breeder", icon: "trophy", requires: "breeder" },
    { id: "marketplace", label: "Market", icon: "shopping-bag" },
    { id: "messages", label: "Chats", icon: "message-circle" },
    { id: "inquiries", label: "Inquiries", icon: "inbox" },
    { id: "discover", label: "Discover", icon: "compass" },
    { id: "breedmatch", label: "Match", icon: "heart-handshake", requires: "breeder" },
    { id: "saved", label: "Saved", icon: "bookmark" },
    { id: "breeds", label: "Breeds", icon: "dna" },
    { id: "notifications", label: "Alerts", icon: "bell" },
    { id: "admin", label: "Admin", icon: "shield-check", requires: "admin" },
    { id: "profile", label: "You", icon: "user" },
  ],
  // Admin is a full-access account: everything a buyer/breeder/ambassador has,
  // plus the Admin Center. Discover sits early because the admin (like every
  // member) can publish to the community timeline from here.
  ADMIN: [
    { id: "home", label: "Home", icon: "home" },
    { id: "admin", label: "Admin", icon: "shield-check", requires: "admin" },
    { id: "discover", label: "Discover", icon: "compass" },
    { id: "marketplace", label: "Market", icon: "shopping-bag" },
    { id: "messages", label: "Chats", icon: "message-circle" },
    { id: "breeder", label: "Breeder", icon: "trophy", requires: "breeder" },
    { id: "inquiries", label: "Inquiries", icon: "inbox" },
    { id: "ambassador", label: "Refer", icon: "crown", requires: "ambassador" },
    { id: "discover", label: "Discover", icon: "compass" },
    { id: "breedmatch", label: "Match", icon: "heart-handshake", requires: "breeder" },
    { id: "saved", label: "Saved", icon: "bookmark" },
    { id: "breeds", label: "Breeds", icon: "dna" },
    { id: "notifications", label: "Alerts", icon: "bell" },
    { id: "profile", label: "You", icon: "user" },
  ],
};

/** Every section id that has an expo-router route in src/app/(app). */
export const ALL_SECTION_IDS: SectionId[] = [
  "home",
  "discover",
  "marketplace",
  "messages",
  "inquiries",
  "saved",
  "breeds",
  "notifications",
  "breeder",
  "ambassador",
  "admin",
  "breedmatch",
  "profile",
];

/** Route path for a section id (expo-router routes in src/app/(app)). */
export function sectionRoute(id: SectionId): string {
  switch (id) {
    case "home":
      return "/home";
    case "feed":
      return "/discover";
    case "discover":
      return "/discover";
    case "marketplace":
      return "/marketplace";
    case "breeds":
      return "/breeds";
    case "breedmatch":
      return "/breedmatch";
    case "breeder":
      return "/breeder";
    case "ambassador":
      return "/ambassador";
    case "admin":
      return "/admin";
    case "messages":
      return "/messages";
    case "inquiries":
      return "/inquiries";
    case "notifications":
      return "/notifications";
    case "saved":
      return "/saved";
    case "profile":
      return "/profile";
    case "settings":
      return "/settings";
  }
}

/**
 * Compute the tabs to display: entitlement-filtered, capped at 5 primary tabs
 * with the rest reachable from Home. Returns route path + label + icon.
 */
export function visibleTabs(ent: EntitlementFlags, max = 5): Array<{ id: SectionId; route: string; label: string; icon: IconName }> {
  const all = VARIANT_TABS[VARIANT] ?? VARIANT_TABS.BUYER;
  const allowed = all.filter((t) => {
    if (!t.requires) return true;
    // An administrator holds full platform access, so the admin entitlement
    // satisfies every role gate. Display only — RLS authorizes every request.
    if (ent.hasAdmin) return true;
    if (t.requires === "breeder") return ent.hasBreeder;
    if (t.requires === "ambassador") return ent.hasAmbassador;
    return false;
  });

  // Profile is the account home and must ALWAYS be reachable from the tab bar —
  // it reserves the last slot instead of being cut off by the cap (previously
  // it was last in every list, so it vanished in every capped variant).
  const profile = allowed.find((t) => t.id === "profile");
  const primary = allowed.filter((t) => t.id !== "profile").slice(0, Math.max(1, max - (profile ? 1 : 0)));
  const list = profile ? [...primary, profile] : primary;
  return list.map((t) => ({ id: t.id, route: sectionRoute(t.id), label: t.label, icon: t.icon }));
}
