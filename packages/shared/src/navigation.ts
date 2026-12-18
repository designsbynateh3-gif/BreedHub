import type { Role } from "./constants";

/**
 * BreedHub is ONE platform delivered through FIVE fully capable interfaces:
 *
 *   - web        → the universal BreedHub application (desktop/web PWA)
 *   - buyer      → complete BreedHub app optimized for Buyers
 *   - breeder    → complete BreedHub app optimized for Breeders
 *   - ambassador → complete BreedHub app optimized for the combined
 *                  Breeder + Brand Ambassador role
 *   - admin      → complete BreedHub app optimized for the Admin role
 *
 * No interface is a "companion app". Each provides the complete platform for
 * every role the signed-in account is entitled to; the config below only
 * controls PRIORITIZATION (nav order, default tab, emphasis). Authorization is
 * ALWAYS resolved server-side against the account's real entitlements — an app
 * build's identity never grants permissions.
 */

export type BreedHubInterface = "web" | "buyer" | "breeder" | "ambassador" | "admin";

export type SectionId =
  | "home"
  | "feed"
  | "discover"
  | "marketplace"
  | "breeds"
  | "breedmatch"
  | "breeder"
  | "ambassador"
  | "admin"
  | "messages"
  | "inquiries"
  | "notifications"
  | "saved"
  | "profile"
  | "settings";

export interface SectionSpec {
  id: SectionId;
  label: string;
  icon: string;
  /** Minimum entitlement needed to see this section at all. */
  requires?: "breeder" | "ambassador" | "admin";
  /** Short role-specific description shown on dashboards. */
  blurb?: string;
}

/**
 * The complete platform catalog. Every interface draws from this catalog —
 * they differ only in which entries they surface prominently.
 */
export const PLATFORM_SECTIONS: Record<SectionId, SectionSpec> = {
  home: { id: "home", label: "Home", icon: "🏠", blurb: "Your personalized BreedHub dashboard" },
  feed: { id: "feed", label: "Feed", icon: "🏠", blurb: "The community social feed" },
  discover: { id: "discover", label: "Discover", icon: "🔭", blurb: "Explore dogs, breeders, and breeds" },
  marketplace: { id: "marketplace", label: "Marketplace", icon: "🛍️", blurb: "Browse and manage dog listings" },
  breeds: { id: "breeds", label: "Breeds", icon: "🧬", blurb: "The breed directory" },
  breedmatch: { id: "breedmatch", label: "BreedMatch", icon: "💞", requires: "breeder", blurb: "Find breeding connections" },
  breeder: { id: "breeder", label: "Breeder Center", icon: "🏆", requires: "breeder", blurb: "Dogs, litters, listings, inquiries" },
  ambassador: { id: "ambassador", label: "Ambassador Center", icon: "👑", requires: "ambassador", blurb: "Referrals, commissions, payouts" },
  admin: { id: "admin", label: "Admin Center", icon: "🛡️", requires: "admin", blurb: "Users, moderation, analytics" },
  messages: { id: "messages", label: "Messages", icon: "💬", blurb: "One unified inbox" },
  inquiries: { id: "inquiries", label: "Inquiries", icon: "📨", blurb: "Buyer inquiries and their status" },
  notifications: { id: "notifications", label: "Notifications", icon: "🔔", blurb: "Everything that happened while away" },
  saved: { id: "saved", label: "Saved", icon: "🔖", blurb: "Your collections" },
  profile: { id: "profile", label: "Profile", icon: "🙋", blurb: "Your public profile" },
  settings: { id: "settings", label: "Settings", icon: "⚙️", blurb: "Account, privacy, subscription" },
};

export interface InterfaceNav {
  interfaceId: BreedHubInterface;
  /** Human name of the app build / interface. */
  name: string;
  /** Primary tab bar / sidebar order for this interface. */
  primary: SectionId[];
  /** Sections shown in an overflow / "More" area. */
  secondary: SectionId[];
  /** The section a signed-in user lands on. */
  defaultSection: SectionId;
  /** Which section the interface most wants to feature on its home dashboard. */
  emphasis: Role;
}

/**
 * Role-aware navigation per interface. The WEB interface adapts to the user's
 * entitlements; mobile builds additionally filter by their variant (the
 * variant only decides DEFAULT experience, never authorization).
 */
export const INTERFACE_NAV: Record<BreedHubInterface, InterfaceNav> = {
  web: {
    interfaceId: "web",
    name: "BreedHub",
    primary: ["feed", "discover", "marketplace", "messages", "saved"],
    secondary: ["breeds", "breedmatch", "breeder", "ambassador", "admin", "inquiries", "notifications", "profile", "settings"],
    defaultSection: "feed",
    emphasis: "buyer",
  },
  buyer: {
    interfaceId: "buyer",
    name: "BreedHub Buyer",
    primary: ["home", "discover", "marketplace", "messages", "profile"],
    secondary: ["feed", "breeds", "saved", "inquiries", "notifications", "settings"],
    defaultSection: "home",
    emphasis: "buyer",
  },
  breeder: {
    interfaceId: "breeder",
    name: "BreedHub Breeder",
    primary: ["home", "breeder", "marketplace", "messages", "profile"],
    secondary: ["discover", "feed", "breedmatch", "breeds", "saved", "inquiries", "notifications", "settings"],
    defaultSection: "home",
    emphasis: "breeder",
  },
  ambassador: {
    interfaceId: "ambassador",
    name: "BreedHub Ambassador",
    primary: ["home", "ambassador", "breeder", "messages", "profile"],
    secondary: ["discover", "feed", "marketplace", "breedmatch", "breeds", "saved", "inquiries", "notifications", "settings"],
    defaultSection: "home",
    emphasis: "ambassador",
  },
  admin: {
    interfaceId: "admin",
    name: "BreedHub Admin",
    primary: ["home", "admin", "discover", "marketplace", "profile"],
    secondary: ["feed", "breeds", "breeder", "ambassador", "messages", "saved", "inquiries", "notifications", "settings"],
    defaultSection: "home",
    emphasis: "admin",
  },
};

export interface EntitlementFlags {
  hasBreeder: boolean;
  hasAmbassador: boolean;
  hasAdmin: boolean;
}

/**
 * Resolve the visible navigation for a user in a given interface.
 * `interfaceId` is the app the user opened; entitlement flags come from the
 * BACKEND (profile + user_entitlements + subscriptions) — never from the app
 * build itself.
 */
export function resolveNavigation(
  interfaceId: BreedHubInterface,
  ent: EntitlementFlags,
): { primary: SectionSpec[]; secondary: SectionSpec[]; defaultSection: SectionId } {
  const nav = INTERFACE_NAV[interfaceId] ?? INTERFACE_NAV.web;

  const allowed = (s: SectionSpec): boolean => {
    if (!s.requires) return true;
    if (s.requires === "breeder") return ent.hasBreeder;
    if (s.requires === "ambassador") return ent.hasAmbassador;
    return ent.hasAdmin;
  };

  // Role-first reordering: the interface's emphasis section moves to front.
  const orderFor: Record<Role, SectionId[]> = {
    buyer: ["home", "discover", "marketplace", "messages", "inquiries", "profile", "feed", "breeds", "breedmatch", "breeder", "ambassador", "admin", "saved", "notifications", "settings"],
    breeder: ["home", "breeder", "marketplace", "messages", "inquiries", "profile", "breedmatch", "discover", "feed", "breeds", "ambassador", "admin", "saved", "notifications", "settings"],
    ambassador: ["home", "ambassador", "breeder", "messages", "inquiries", "profile", "breedmatch", "marketplace", "discover", "feed", "breeds", "admin", "saved", "notifications", "settings"],
    admin: ["home", "admin", "discover", "marketplace", "inquiries", "profile", "feed", "breeds", "breeder", "ambassador", "messages", "saved", "notifications", "settings"],
  };
  const rank = (id: SectionId): number => {
    const idx = orderFor[nav.emphasis].indexOf(id);
    return idx === -1 ? 99 : idx;
  };

  const all = Object.values(PLATFORM_SECTIONS).filter(allowed);
  const primaryIds = new Set(nav.primary);
  const primary = all
    .filter((s) => primaryIds.has(s.id))
    .sort((a, b) => rank(a.id) - rank(b.id));
  const secondary = all
    .filter((s) => !primaryIds.has(s.id))
    .sort((a, b) => rank(a.id) - rank(b.id));

  const def = PLATFORM_SECTIONS[nav.defaultSection];
  return {
    primary,
    secondary,
    defaultSection: allowed(def) ? nav.defaultSection : (primary[0]?.id ?? "home"),
  };
}

/** Canonical web URL for a section — used for deep links shared from mobile. */
export function sectionWebPath(id: SectionId): string {
  switch (id) {
    case "home":
    case "feed":
      return "/app/feed";
    case "discover":
      return "/app/discover";
    case "marketplace":
      return "/app/marketplace";
    case "breeds":
      return "/breeds";
    case "breedmatch":
      return "/app/breedmatch";
    case "breeder":
      return "/app/breeder-center";
    case "ambassador":
      return "/app/ambassador-center";
    case "admin":
      return "/app/admin-center";
    case "messages":
      return "/app/messages";
    case "inquiries":
      return "/app/inquiries";
    case "notifications":
      return "/app/notifications";
    case "saved":
      return "/app/saved";
    case "profile":
      return "/app/profile";
    case "settings":
      return "/app/settings";
  }
}
