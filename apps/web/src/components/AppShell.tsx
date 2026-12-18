"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { T, Avatar } from "@breedhub/ui";
import { getSupabaseBrowser } from "@breedhub/shared";
import { useCurrentProfile, useMyEntitlement } from "@/lib/hooks";

import {
  Home,
  Compass,
  ShoppingBag,
  MessageCircle,
  Bookmark,
  Bell,
  HeartHandshake,
  Trophy,
  Crown,
  ShieldCheck,
  PawPrint,
  Dog,
  Inbox,
  User,
  Settings,
  type LucideIcon,
} from "lucide-react";

/**
 * The complete platform catalog in app-shell order. `breeds` is the Breed
 * Directory — a primary discovery surface that was previously reachable on the
 * website only by guessing the URL.
 */
const SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  // Order matters twice over: the first five fill the mobile bottom bar and the
  // sixth is its overflow slot, so the shopper's core loop (feed, discover,
  // marketplace, messages, saved) stays put and Inquiries — where a buyer
  // tracks the inquiries they sent — is always one tap away.
  { id: "feed", label: "Feed", icon: Home },
  { id: "discover", label: "Discover", icon: Compass },
  { id: "marketplace", label: "Marketplace", icon: ShoppingBag },
  { id: "messages", label: "Messages", icon: MessageCircle },
  { id: "saved", label: "Saved", icon: Bookmark },
  { id: "inquiries", label: "Inquiries", icon: Inbox },
  { id: "breeds", label: "Breeds", icon: Dog },
  { id: "notifications", label: "Notifications", icon: Bell },
];

/**
 * Section → route. Most sections live under `/app/…`, but the Breed Directory
 * also exists as a public route; inside the shell we stay in the shell.
 */
function sectionHref(id: string): string {
  if (id === "breeds") return "/app/breeds";
  return `/app/${id}`;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: profile } = useCurrentProfile();
  const { data: ent } = useMyEntitlement();
  const [menuOpen, setMenuOpen] = useState(false);

  const active = (pathname.split("/")[2] ?? "feed") as string;

  const nav: { id: string; label: string; icon: LucideIcon }[] = [...SECTIONS];
  if (ent?.hasBreeder) nav.push({ id: "breedmatch", label: "BreedMatch", icon: HeartHandshake });
  if (ent?.hasBreeder) nav.push({ id: "breeder-center", label: "Breeder Center", icon: Trophy });
  if (ent?.hasAmbassador) nav.push({ id: "ambassador-center", label: "Ambassador", icon: Crown });
  if (ent?.hasAdmin) nav.push({ id: "admin-center", label: "Admin", icon: ShieldCheck });

  const mobileNav = nav.slice(0, 5);
  const overflowNav = nav.length > 5 ? nav[5] : null;

  const signOut = async () => {
    await getSupabaseBrowser().auth.signOut();
    router.replace("/login");
  };

  return (
    <div style={{ minHeight: "100vh", background: T.void }}>
      {/* Top nav */}
      <nav
        className="glass"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 20px",
          borderBottom: `1px solid ${T.border}`,
        }}
      >
        <Link href="/app/feed" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: `linear-gradient(135deg, ${T.cyan}, ${T.violet})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 17,
            }}
          >
            <PawPrint size={16} color="#fff" />
          </div>
          <span className="font-display" style={{ fontWeight: 700, fontSize: 17, display: "none" }}>
            BreedHub
          </span>
        </Link>

        <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const q = (e.currentTarget.q as HTMLInputElement).value.trim();
              router.push(`/app/discover?q=${encodeURIComponent(q)}`);
            }}
          >
            <input
              name="q"
              placeholder="Search dogs, breeds, breeders…"
              className="input"
              style={{ width: "min(360px, 60vw)", padding: "8px 14px", fontSize: 13 }}
            />
          </form>
        </div>

        {/* Desktop nav */}
        <div style={{ display: "flex", gap: 2, alignItems: "center" }} className="hide-mobile">
          {nav.slice(0, 7).map(({ id, label, icon: Icon }) => (
            <Link
              key={id}
              href={sectionHref(id)}
              className="nav-pill"
              style={{
                fontSize: 12.5,
                fontWeight: active === id ? 700 : 500,
                color: active === id ? T.cyan : T.muted,
                borderBottom: active === id ? `2px solid ${T.cyan}` : "2px solid transparent",
                padding: "6px 10px",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Icon size={12} />
              {label}
            </Link>
          ))}
        </div>

        <button
          onClick={() => setMenuOpen((v) => !v)}
          style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer" }}
          aria-label="Account menu"
        >
          <Avatar name={profile?.display_name ?? "?"} url={profile?.avatar_url} size={34} />
        </button>

        {menuOpen && (
          <div className="menu-pop" style={{ position: "absolute", top: 58, right: 16, zIndex: 200 }}>
            <div style={{ padding: "10px 14px", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{profile?.display_name}</div>
              <div style={{ color: T.muted, fontSize: 12 }}>@{profile?.handle}</div>
            </div>
            {nav.map(({ id, label, icon: Icon }) => (
              <Link
                key={id}
                href={sectionHref(id)}
                onClick={() => setMenuOpen(false)}
                className="menu-item"
                style={{ display: "flex", alignItems: "center", gap: 8 }}
              >
                <Icon size={14} />
                {label}
              </Link>
            ))}
            <Link href="/app/profile" onClick={() => setMenuOpen(false)} className="menu-item" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <User size={14} />
              Profile
            </Link>
            <Link href="/app/settings" onClick={() => setMenuOpen(false)} className="menu-item" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Settings size={14} />
              Settings
            </Link>
            <button onClick={signOut} className="menu-item danger">→ Sign out</button>
          </div>
        )}
      </nav>

      <main style={{ maxWidth: 1080, margin: "0 auto", padding: "16px" }}>{children}</main>

      {/* Bottom nav (mobile) */}
      <div
        className="glass bottom-nav"
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          display: "flex",
          justifyContent: "space-around",
          padding: "8px 4px calc(8px + env(safe-area-inset-bottom))",
          borderTop: `1px solid ${T.border}`,
        }}
      >
        {mobileNav.map(({ id, label, icon: Icon }) => (
          <Link
            key={id}
            href={sectionHref(id)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2,
              fontSize: 10,
              color: active === id ? T.cyan : T.muted,
              fontWeight: active === id ? 700 : 500,
              flex: 1,
              textAlign: "center",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon size={20} />
            </span>
            {label}
          </Link>
        ))}
        {/* Mobile overflow. The bar shows 5 destinations; everything else is one
            tap away here, so no section (Breeds, BreedMatch, Breeder Center,
            Ambassador, Admin, Profile, Settings) is ever unreachable on a phone. */}
        {overflowNav && (
          <Link
            href={sectionHref(overflowNav.id)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2,
              fontSize: 10,
              color: active === overflowNav.id ? T.cyan : T.muted,
              fontWeight: active === overflowNav.id ? 700 : 500,
              flex: 1,
              textAlign: "center",
            }}
            className="show-mobile"
          >
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
              <overflowNav.icon size={20} />
            </span>
            {overflowNav.label}
          </Link>
        )}
      </div>
    </div>
  );
}