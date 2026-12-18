"use client";
import { useEffect } from "react";
import Link from "next/link";
import { T, Button, Badge } from "@breedhub/ui";
import {
  PawPrint,
  Camera,
  HeartHandshake,
  Compass,
  MessageCircle,
  BadgeCheck,
  Dna,
  Box,
  LayoutDashboard,
  Trophy,
  Zap,
  ShoppingCart,
  Dog,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { APP_DOWNLOADS } from "@/lib/app-downloads";

const FEATURES_TOP: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: PawPrint, title: "Marketplace", text: "Structured dog listings with photos, video, health info, and optional 3D previews." },
  { icon: Camera, title: "Social Feed", text: "Share litter updates, dog photography, show wins, and kennel life with the community." },
  { icon: HeartHandshake, title: "BreedMatch", text: "A specialized network for finding responsible breeding connections between dogs." },
  { icon: Compass, title: "Discover", text: "A Pinterest-style visual engine for exploring breeds, dogs, breeders, and litters." },
];

const FEATURES_SECONDARY: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: MessageCircle, title: "Messaging", text: "One unified inbox across the whole ecosystem — buyer to breeder, breeder to breeder." },
  { icon: BadgeCheck, title: "Verified breeder badges", text: "Verification reduces scams while breeders build durable reputations." },
  { icon: Dna, title: "Health-aware", text: "Health testing, pedigree, and vaccination records with clear breeder-provided vs verified statuses." },
  { icon: Box, title: "FlickScan 3D™", text: "Walk around a dog once to capture a 3D model buyers can inspect from every angle." },
  { icon: LayoutDashboard, title: "Breeder Center", text: "Dogs, litters, listings, inquiries, clients, and analytics — one professional command center." },
];

export default function LandingPage() {
  useEffect(() => {
    const sw = "/sw.js";
    if ("serviceWorker" in navigator && location.origin.includes("localhost") === false) {
      navigator.serviceWorker?.register(sw).catch(() => {});
    }
  }, []);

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
          <span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>
            BreedHub
          </span>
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
      <section
        style={{
          position: "relative",
          overflow: "hidden",
          textAlign: "center",
          padding: "120px 24px 100px",
          background: `radial-gradient(ellipse at 50% 20%, rgba(0,212,255,0.10), transparent 55%), radial-gradient(ellipse at 80% 60%, rgba(139,92,246,0.10), transparent 50%), ${T.void}`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `linear-gradient(${T.border} 1px, transparent 1px), linear-gradient(90deg, ${T.border} 1px, transparent 1px)`,
            backgroundSize: "70px 70px",
            opacity: 0.25,
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "relative", maxWidth: 760, margin: "0 auto" }}>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 24 }}>
            <Badge variant="cyan">Marketplace</Badge>
            <Badge variant="violet">Social network</Badge>
            <Badge variant="gold">BreedMatch</Badge>
            <Badge variant="green">FlickScan 3D™</Badge>
          </div>
          <h1
            className="font-display hero-gradient-text"
            style={{ fontSize: "clamp(44px, 8vw, 84px)", fontWeight: 700, letterSpacing: -2, lineHeight: 1.05 }}
          >
            The future of dog breeding &amp; community
          </h1>
          <p style={{ color: T.muted, fontSize: 18, margin: "24px auto", maxWidth: 560, lineHeight: 1.7 }}>
            BreedHub is where dog lovers discover, breeders build thriving businesses, and responsible
            breeding connects — all in one unified platform.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/signup">
              <Button variant="cyan" size="lg">
                Create your free account
              </Button>
            </Link>
            <Link href="/login">
              <Button variant="ghost" size="lg">
                I already have an account
              </Button>
            </Link>
          </div>
          <p style={{ color: T.muted, fontSize: 12, marginTop: 20 }}>
            You must create an account to access the platform. Regular dog lovers are always free.
          </p>
        </div>
      </section>

      {/* TOP FEATURES */}
      <section style={{ maxWidth: 1080, margin: "0 auto", padding: "80px 24px" }}>
        <h2 className="font-display" style={{ fontSize: 34, fontWeight: 700, textAlign: "center", marginBottom: 8 }}>
          One platform. Every side of the dog world.
        </h2>
        <p style={{ color: T.muted, textAlign: "center", marginBottom: 48 }}>
          Built for buyers, breeders, kennels, and the community that loves them.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
          {FEATURES_TOP.map((f) => (
            <div key={f.title} className="card" style={{ padding: 24 }}>
              <div style={{ color: T.cyan, marginBottom: 12 }}><f.icon size={34} /></div>
              <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>{f.title}</h3>
              <p style={{ color: T.muted, fontSize: 14, lineHeight: 1.6 }}>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* BREEDER PITCH */}
      <section
        style={{
          padding: "80px 24px",
          background: "linear-gradient(135deg, rgba(245,200,66,0.06), transparent 60%)",
        }}
      >
        <div style={{ maxWidth: 900, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 40, alignItems: "center" }}>
          <div>
            <Badge variant="gold" className="mb"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Trophy size={14} /> For breeders</span></Badge>
            <h2 className="font-display" style={{ fontSize: 32, fontWeight: 700, margin: "12px 0" }}>
              Turn your kennel into a business
            </h2>
            <p style={{ color: T.muted, fontSize: 15, lineHeight: 1.8, marginBottom: 20 }}>
              Professional breeder profiles, digital kennel space, dog records you keep once and reuse
              everywhere, litter management, marketplace listings, BreedMatch profiles, breeding inquiries,
              client management, and real analytics. Every feature exists on the web and in the Breeder app.
            </p>
            <ul style={{ listStyle: "none", display: "grid", gap: 8 }}>
              {[
                "Unlimited marketplace listings",
                "Canonical dog profiles — list, post, or breed the same dog",
                "Litter tracking from pregnancy to pickup",
                "Breeder subscription from $29/mo (Stripe-secured)",
                "Buyers can inquiry, reserve, and message in one place",
              ].map((li) => (
                <li key={li} style={{ fontSize: 14, color: T.text }}>
                  ✓ {li}
                </li>
              ))}
            </ul>
          </div>
          <div className="card" style={{ padding: 28 }}>
            <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 20 }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  background: `linear-gradient(135deg, ${T.gold}, ${T.goldDim})`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Trophy size={30} color="#fff" />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 18 }}>Breeder Pro</div>
                <div style={{ color: T.muted, fontSize: 13 }}>Monthly · Annual with savings</div>
              </div>
            </div>
            {[
              "Vet your sales pipeline with real insights",
              "Standard + promotional referral links",
              "Future 3D FlickScan capture on your phone",
              "Health/pedigree presentation buyers trust",
            ].map((p) => (
              <div key={p} style={{ padding: "10px 0", borderTop: `1px solid ${T.border}`, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
                <Zap size={14} color={T.gold} /> {p}
              </div>
            ))}
            <Link href="/signup">
              <Button variant="gold" className="btn-block" style={{ marginTop: 20 }}>
                Become a Breeder
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* MARKETPLACE PITCH */}
      <section style={{ maxWidth: 1080, margin: "0 auto", padding: "80px 24px" }}>
        <div className="card" style={{ padding: "48px 32px", textAlign: "center" }}>
          <Badge variant="cyan" className="mb"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><ShoppingCart size={14} /> For buyers</span></Badge>
          <h2 className="font-display" style={{ fontSize: 32, fontWeight: 700, margin: "12px 0" }}>
            Find the right dog, from the right breeder
          </h2>
          <p style={{ color: T.muted, maxWidth: 640, margin: "0 auto 32px", lineHeight: 1.8 }}>
            Browse a Pinterest-style marketplace, save dogs and litters into collections, follow breeders
            and breeds, and message breeders directly — with the information that matters: health testing,
            pedigree, temperament, and real breeder reputation.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, textAlign: "left" }}>
            {FEATURES_SECONDARY.slice(0, 4).map((f) => (
              <div key={f.title} style={{ background: T.surface, borderRadius: 14, padding: 18 }}>
                <div style={{ color: T.violet, marginBottom: 8 }}><f.icon size={28} /></div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{f.title}</div>
                <div style={{ color: T.muted, fontSize: 13, lineHeight: 1.6 }}>{f.text}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* BREEDMATCH */}
      <section style={{ maxWidth: 1080, margin: "0 auto", padding: "0 24px 80px" }}>
        <div style={{ maxWidth: 900, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 40, alignItems: "center" }}>
          <div className="card" style={{ padding: 28, border: `1px solid ${T.violet}44` }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 16, background: `${T.violet}22` }}><HeartHandshake size={40} color={T.violet} /></div>
              <div>
                <div className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>BreedMatch</div>
                <div style={{ color: T.muted, fontSize: 13 }}>Responsible breeding connections</div>
              </div>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              {[
                "Structured breeding profiles: health testing, pedigree, temperament, fees",
                "Filter candidates by breed, sex, location, distance, and availability",
                "Professional breeding inquiries — not a casual dating app",
                "Tracks history and state of every inquiry",
              ].map((li) => (
                <div key={li} style={{ fontSize: 14, color: T.text }}>✓ {li}</div>
              ))}
            </div>
            <p style={{ marginTop: 16, fontSize: 12, color: T.muted }}>
              BreedHub organizes information and facilitates communication. Evaluating genetic compatibility,
              fertility, and health remains the responsibility of breeders and qualified veterinary professionals.
            </p>
          </div>
          <div>
            <Badge variant="violet" className="mb"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><HeartHandshake size={14} /> For the future of breeding</span></Badge>
            <h2 className="font-display" style={{ fontSize: 34, fontWeight: 700, margin: "12px 0 16px" }}>
              Real breeding work happens here
            </h2>
            <p style={{ color: T.muted, fontSize: 15, lineHeight: 1.8 }}>
              Keep dogs marked as stud, breeding female, planned, or not breeding. Build pedigrees, track
              health and genetic testing, define breeding fees, and let other breeders send thoughtful,
              contextual inquiries straight to your inbox.
            </p>
            <Link href="/signup">
              <Button variant="violet" size="lg" style={{ marginTop: 24 }}>
                Explore BreedMatch
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* 3D */}
      <section style={{ maxWidth: 1080, margin: "0 auto", padding: "80px 24px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 40, alignItems: "center" }}>
          <div>
            <Badge variant="cyan" className="mb">◉ FlickScan 3D™</Badge>
            <h2 className="font-display" style={{ fontSize: 34, fontWeight: 700, margin: "12px 0" }}>
              Turn a walk around the dog into a 3D model
            </h2>
            <p style={{ color: T.muted, fontSize: 15, lineHeight: 1.8 }}>
              Keep a dog still, start the capture, and walk around it once. FlickScan captures the frame
              sequence, uploads it to your BreedHub asset pipeline, and processes it into an interactive
              3D preview buyers can rotate, zoom, and inspect on your listing. Fully optional — every listing
              works perfectly with standard photos.
            </p>
          </div>
          <div
            className="card"
            style={{
              padding: 40,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 16,
              border: `1px solid ${T.cyan}44`,
            }}
          >
            <div
              style={{
                width: 160,
                height: 160,
                borderRadius: 20,
                background: `linear-gradient(135deg, ${T.cyan}22, ${T.violet}22)`,
                border: `2px solid ${T.cyan}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Dog size={112} color={T.void} opacity={0.9} />
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <Badge variant="green">3D Model Ready</Badge>
              <Badge variant="cyan">60+ frames</Badge>
            </div>
            <p style={{ color: T.muted, fontSize: 13, textAlign: "center", maxWidth: 300 }}>
              Capture on the Breeder app, view and manage on the web.
            </p>
          </div>
        </div>
      </section>

      {/* GET THE APPS */}
      <section style={{ maxWidth: 1080, margin: "0 auto", padding: "0 24px 80px" }}>
        <div className="card" style={{ padding: "48px 32px" }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <Badge variant="cyan" className="mb">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Smartphone size={14} /> Get the apps
              </span>
            </Badge>
            <h2 className="font-display" style={{ fontSize: 32, fontWeight: 700, margin: "12px 0 8px" }}>
              Your account, on every device
            </h2>
            <p style={{ color: T.muted, maxWidth: 560, margin: "0 auto", lineHeight: 1.7 }}>
              Download the Android app for how you use BreedHub — or keep using the website. Every
              client shares one account, one database, and one subscription.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            {APP_DOWNLOADS.map((app) => (
              <Link key={app.id} href="/download" style={{ textDecoration: "none" }}>
                <div
                  style={{
                    background: T.surface,
                    borderRadius: 14,
                    padding: 20,
                    height: "100%",
                    border: `1px solid ${T.border}`,
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{app.name}</div>
                  <div style={{ color: T.muted, fontSize: 13, lineHeight: 1.6, marginBottom: 12 }}>{app.tagline}</div>
                  <span style={{ color: T.cyan, fontSize: 13, fontWeight: 600 }}>Get the app →</span>
                </div>
              </Link>
            ))}
          </div>
          <p style={{ fontSize: 12.5, color: T.muted, textAlign: "center", marginTop: 20 }}>
            The website is the complete BreedHub experience — the apps are the same platform in a native shell.
          </p>
        </div>
      </section>

      {/* CTA */}
      <section style={{ padding: "60px 24px 100px", textAlign: "center" }}>
        <h2 className="font-display" style={{ fontSize: 38, fontWeight: 700, marginBottom: 12 }}>
          Ready to meet your next best friend?
        </h2>
        <p style={{ color: T.muted, marginBottom: 32 }}>
          Free forever for dog lovers. Breeders upgrade whenever they&apos;re ready.
        </p>
        <Link href="/signup">
          <Button variant="cyan" size="lg">
            Create your account →
          </Button>
        </Link>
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
            <Link href="/download" style={{ fontSize: 13, color: T.cyan, fontWeight: 600 }}>
              Download the apps
            </Link>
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