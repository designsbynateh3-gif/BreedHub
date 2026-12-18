"use client";
import Link from "next/link";
import { T, Button, Badge } from "@breedhub/ui";
import { PawPrint, Smartphone, Compass, Store, Check, ShieldCheck, ArrowRight, Download } from "lucide-react";
import { APP_DOWNLOADS, apkUrl, isAppAvailable, type AppDownload } from "@/lib/app-downloads";

const ICONS: Record<AppDownload["id"], typeof Compass> = {
  buyer: Compass,
  breeder: Store,
};

const ACCENTS: Record<AppDownload["accent"], { color: string; bg: string; border: string }> = {
  cyan: { color: T.cyan, bg: `${T.cyan}1a`, border: `${T.cyan}44` },
  gold: { color: T.gold, bg: `${T.gold}1a`, border: `${T.gold}44` },
};

const INSTALL_STEPS = [
  { t: "Download the APK", d: "Tap the Download button for the app you want. Android may warn about sideloading — that's normal for direct APK downloads." },
  { t: "Allow this source", d: "When prompted, allow installs from your browser / file manager. BreedHub APKs are signed with the BreedHub release certificate." },
  { t: "Open and sign in", d: "Open the file, install, and sign in with your BreedHub account. Your dogs, saved items, messages, and subscription are already there — every app shares one account." },
];

export default function DownloadPage() {
  return (
    <div>
      {/* NAV */}
      <nav
        className="glass"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          display: "flex",
          alignItems: "center",
          gap: 24,
          padding: "14px 24px",
          borderBottom: `1px solid ${T.border}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: `linear-gradient(135deg, ${T.cyan}, ${T.violet})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <PawPrint size={22} color="#fff" />
          </div>
          <Link href="/" className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>
            BreedHub
          </Link>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10, alignItems: "center" }}>
          <Link href="/login">
            <Button variant="ghost">Sign in</Button>
          </Link>
          <Link href="/signup">
            <Button variant="gold">Join Free</Button>
          </Link>
        </div>
      </nav>

      {/* HERO */}
      <section style={{ textAlign: "center", padding: "80px 24px 20px" }}>
        <Badge variant="cyan" className="mb">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Smartphone size={14} /> Android apps
          </span>
        </Badge>
        <h1 className="font-display hero-gradient-text" style={{ fontSize: "clamp(38px, 6vw, 64px)", fontWeight: 700, letterSpacing: -1.5, margin: "10px auto 12px" }}>
          Get the BreedHub apps
        </h1>
        <p style={{ color: T.muted, fontSize: 17, maxWidth: 620, margin: "0 auto", lineHeight: 1.7 }}>
          One account. Every device. Sign in anywhere and your dogs, saved items, messages, and
          subscription are already there. Install the app that matches how you use BreedHub.
        </p>
      </section>

      {/* APP CARDS */}
      <section style={{ maxWidth: 1080, margin: "0 auto", padding: "48px 24px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18, alignItems: "stretch" }}>
          {APP_DOWNLOADS.map((app) => {
            const Icon = ICONS[app.id];
            const a = ACCENTS[app.accent];
            return (
              <div key={app.id} className="card" style={{ padding: 26, display: "flex", flexDirection: "column", border: `1px solid ${a.border}` }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 16,
                    background: a.bg,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 14,
                  }}
                >
                  <Icon size={30} color={a.color} />
                </div>
                <h2 style={{ fontSize: 20, fontWeight: 700 }}>{app.name}</h2>
                <p style={{ color: T.muted, fontSize: 14, margin: "4px 0 14px" }}>{app.tagline}</p>
                <ul style={{ listStyle: "none", display: "grid", gap: 8, marginBottom: 20 }}>
                  {app.features.map((f) => (
                    <li key={f} style={{ fontSize: 13.5, color: T.text, display: "flex", gap: 8, alignItems: "flex-start" }}>
                      <Check size={15} color={T.green} style={{ marginTop: 2, flexShrink: 0 }} />
                      {f}
                    </li>
                  ))}
                </ul>
                <div style={{ marginTop: "auto", display: "grid", gap: 8 }}>
                  {isAppAvailable(app) ? (
                    <>
                      <a href={apkUrl(app)} download rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                        <Button variant={app.accent === "gold" ? "gold" : "cyan"} className="btn-block">
                          <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                            <Download size={17} /> Download APK
                          </span>
                        </Button>
                      </a>
                      <p style={{ fontSize: 12, color: T.muted, textAlign: "center" }}>
                        Android · signed by BreedHub · {app.packageName.replace("com.breedhub.", "")} build
                      </p>
                    </>
                  ) : (
                    <>
                      <Button variant="ghost" className="btn-block" disabled>
                        Link coming soon
                      </Button>
                      <p style={{ fontSize: 12, color: T.muted, textAlign: "center" }}>
                        Available on the website today — the Android download publishes shortly.
                      </p>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p style={{ fontSize: 12.5, color: T.muted, textAlign: "center", marginTop: 18, maxWidth: 640, marginLeft: "auto", marginRight: "auto", lineHeight: 1.6 }}>
          Only install BreedHub APKs from links here or from someone you trust who received them from
          BreedHub. Your login lets you use the same account on any device — no separate registration.
        </p>
      </section>

      {/* INSTALL STEPS */}
      <section style={{ maxWidth: 900, margin: "0 auto", padding: "0 24px 80px" }}>
        <div className="card" style={{ padding: "36px 32px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 22 }}>
            <ShieldCheck size={22} color={T.cyan} />
            <h2 className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>Installing on Android</h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
            {INSTALL_STEPS.map((s, i) => (
              <div key={s.t} style={{ background: T.surface, borderRadius: 14, padding: 18 }}>
                <div style={{ width: 30, height: 30, borderRadius: "50%", background: `${T.cyan}1a`, color: T.cyan, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, marginBottom: 10 }}>
                  {i + 1}
                </div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{s.t}</div>
                <div style={{ color: T.muted, fontSize: 13, lineHeight: 1.6 }}>{s.d}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 22, paddingTop: 18, borderTop: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>
              Prefer the browser? <strong>Every feature also works on the website</strong> — the apps
              are the same platform in a native shell.
            </p>
            <Link href="/signup">
              <Button variant="ghost" style={{ flexShrink: 0 }}>
                Sign in on the web <ArrowRight size={16} style={{ marginLeft: 6 }} />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: `1px solid ${T.border}`, padding: "40px 24px" }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", display: "flex", flexWrap: "wrap", gap: 40, justifyContent: "space-between" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <PawPrint size={20} color={T.cyan} />
              <span className="font-display" style={{ fontWeight: 700, fontSize: 18 }}>BreedHub</span>
            </div>
            <p style={{ color: T.muted, fontSize: 13 }}>The future of dog breeding &amp; community.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(140px, 1fr))", gap: 24 }}>
            <div style={{ display: "grid", gap: 8 }}>
              <Link href="/terms"><span style={{ fontSize: 13, color: T.muted }}>Terms of Service</span></Link>
              <Link href="/privacy"><span style={{ fontSize: 13, color: T.muted }}>Privacy Policy</span></Link>
              <Link href="/responsible-breeding"><span style={{ fontSize: 13, color: T.muted }}>Responsible Breeding Policy</span></Link>
              <Link href="/animal-welfare"><span style={{ fontSize: 13, color: T.muted }}>Animal Welfare Policy</span></Link>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              <Link href="/marketplace-rules"><span style={{ fontSize: 13, color: T.muted }}>Marketplace Rules</span></Link>
              <Link href="/community-guidelines"><span style={{ fontSize: 13, color: T.muted }}>Community Guidelines</span></Link>
              <Link href="/refunds"><span style={{ fontSize: 13, color: T.muted }}>Refund Policy</span></Link>
              <Link href="/prohibited-content"><span style={{ fontSize: 13, color: T.muted }}>Prohibited Content</span></Link>
            </div>
          </div>
        </div>
        <div style={{ maxWidth: 1080, margin: "40px auto 0", borderTop: `1px solid ${T.border}`, paddingTop: 20, color: T.muted, fontSize: 12 }}>
          © {new Date().getFullYear()} BreedHub. All rights reserved.
        </div>
      </footer>
    </div>
  );
}