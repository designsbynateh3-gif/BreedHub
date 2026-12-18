"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabaseBrowser } from "@breedhub/shared";
import { T, Button, Input, Textarea, Chip, Badge, ErrorBanner } from "@breedhub/ui";
import { normalizeInterests } from "@breedhub/shared";
import { PawPrint, Trophy } from "lucide-react";

/** Onboarding distance choices → the persisted `browsing_distance_miles`. */
const DISTANCE_OPTIONS: Array<{ label: string; miles: number }> = [
  { label: "25 mi", miles: 25 },
  { label: "50 mi", miles: 50 },
  { label: "100 mi", miles: 100 },
  { label: "Anywhere", miles: 1000 },
];

const BREED_OPTIONS = [
  "French Bulldog", "Golden Retriever", "German Shepherd", "Dachshund", "Poodle",
  "Rottweiler", "Bulldog", "Labrador Retriever", "Siberian Husky", "Shih Tzu",
  "Boxer", "Corgi", "Doberman", "Cavalier", "Beagle",
];

const CERT_OPTIONS = ["OFA", "AKC Registered", "CERF", "Embark DNA", "PDWRA", "PennHIP", "BAER", "Cardiac"];

export default function OnboardingPage() {
  return (
    <Suspense fallback={null}>
      <OnboardingPageInner />
    </Suspense>
  );
}

function OnboardingPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const type = params.get("type") === "breeder" ? "breeder" : "buyer";
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [interests, setInterests] = useState<string[]>([]);
  const [location, setLocation] = useState("");
  const [distance, setDistance] = useState("50 mi");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [kennel, setKennel] = useState("");
  const [website, setWebsite] = useState("");
  const [years, setYears] = useState("");
  const [breeds, setBreeds] = useState("");
  const [certs, setCerts] = useState<string[]>([]);
  const [plan, setPlan] = useState<"monthly" | "annual">("monthly");

  const toggle = (list: string[], set: (v: string[]) => void, value: string) => {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const buyerSteps = [
    { title: "What breeds interest you?", sub: "We'll personalize your feed and discovery." },
    { title: "Where should we look?", sub: "Set your location so breeders near you can be found." },
    { title: "Complete your profile", sub: "Help breeders know you're serious." },
  ];

  const breederSteps = [
    { title: "Kennel information", sub: "Set up your professional identity." },
    { title: "Your breeding program", sub: "Tell buyers about what you breed." },
    { title: "Choose your plan", sub: "Activate your Breeder Center." },
  ];

  const steps = type === "breeder" ? breederSteps : buyerSteps;
  const isLast = step === steps.length - 1;

  const saveBase = async () => {
    const client = getSupabaseBrowser();
    const { data: { user } } = await client.auth.getUser();
    if (!user) return;
    // Interests and browsing distance are REAL preferences: they are persisted
    // here and consumed by discovery ("For you" / distance-aware sorting) in
    // every interface. Previously these answers were collected and thrown away.
    const typedBreeds = type === "breeder" ? breeds.split(",") : [];
    const preferenceList = normalizeInterests([...interests, ...typedBreeds]);
    const chosenDistance =
      DISTANCE_OPTIONS.find((d) => d.label === distance)?.miles ?? 50;

    const profile: Record<string, unknown> = {
      display_name: displayName || undefined,
      bio: bio || undefined,
      location: location || undefined,
      onboarded: true,
      updated_at: new Date().toISOString(),
      browsing_distance_miles: chosenDistance,
    };
    if (preferenceList.length > 0) profile.interests = preferenceList;
    if (type === "breeder") {
      profile.kennel_name = kennel || undefined;
      profile.website = website || undefined;
      profile.years_breeding = years ? Number(years) : undefined;
      profile.primary_breeds = breeds ? breeds.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
      // Self-reported health testing / registry claims. These are the breeder's
      // own declarations and never render as BreedHub verification — see
      // `profiles.verification_state` for the admin-confirmed state.
      profile.health_declarations = certs.length ? certs : undefined;
    }
    await client.from("profiles").update(profile as never).eq("id", user.id);
  };

  const startCheckout = async (interval: "month" | "year") => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interval }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start checkout.");
      window.location.href = data.url;
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  };

  const next = async () => {
    setError(null);
    if (!isLast) {
      if (step === 0 && type === "breeder" && !kennel.trim()) {
        setError("Please set a kennel name.");
        return;
      }
      setStep((s) => s + 1);
      return;
    }
    await saveBase();
    if (type === "breeder") {
      await startCheckout(plan === "monthly" ? "month" : "year");
      return;
    }
    router.push("/app/feed");
  };

  const renderStep = () => {
    if (type === "buyer") {
      if (step === 0)
        return (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {BREED_OPTIONS.map((b) => (
              <Chip key={b} active={interests.includes(b)} onClick={() => toggle(interests, setInterests, b)}>{b}</Chip>
            ))}
          </div>
        );
      if (step === 1)
        return (
          <div style={{ display: "grid", gap: 12 }}>
            <Input placeholder="City, State or Zip Code" value={location} onChange={(e) => setLocation(e.target.value)} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {DISTANCE_OPTIONS.map((r) => (
                <Chip key={r.label} active={distance === r.label} onClick={() => setDistance(r.label)}>{r.label}</Chip>
              ))}
            </div>
          </div>
        );
      return (
        <div style={{ display: "grid", gap: 12 }}>
          <Input placeholder="Your display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <Textarea placeholder="Tell breeders a bit about yourself (optional)" value={bio} onChange={(e) => setBio(e.target.value)} />
          <p style={{ color: T.muted, fontSize: 12 }}>⭐ Buyers with complete profiles get faster responses from breeders.</p>
        </div>
      );
    }

    if (step === 0)
      return (
        <div style={{ display: "grid", gap: 12 }}>
          <Input placeholder="Kennel name" value={kennel} onChange={(e) => setKennel(e.target.value)} />
          <Input placeholder="Website (optional)" value={website} onChange={(e) => setWebsite(e.target.value)} />
          <Input placeholder="Years breeding" type="number" value={years} onChange={(e) => setYears(e.target.value)} />
        </div>
      );
    if (step === 1)
      return (
        <div style={{ display: "grid", gap: 12 }}>
          <Input placeholder="Primary breeds, comma separated (e.g. French Bulldog, Poodle)" value={breeds} onChange={(e) => setBreeds(e.target.value)} />
          <Textarea placeholder="Tell buyers about your breeding program…" value={bio} onChange={(e) => setBio(e.target.value)} />
          <div>
            <p style={{ color: T.muted, fontSize: 13, marginBottom: 8 }}>Health testing & certifications:</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {CERT_OPTIONS.map((c) => (
                <Chip key={c} active={certs.includes(c)} onClick={() => toggle(certs, setCerts, c)}>{c}</Chip>
              ))}
            </div>
          </div>
        </div>
      );
    return (
      <div style={{ display: "grid", gap: 12 }}>
        {[
          { id: "monthly" as const, label: "Monthly", price: "$29/mo", perks: ["Unlimited listings", "3D FlickScan uploads", "Verified badge", "Analytics dashboard"] },
          { id: "annual" as const, label: "Annual", price: "$249/yr", badge: "Save 28%", perks: ["Everything in Monthly", "Featured breeder spot", "Early feature access", "Priority support"] },
        ].map((p) => (
          <button key={p.id} onClick={() => setPlan(p.id)} style={{
            padding: 16, borderRadius: 14, cursor: "pointer", textAlign: "left",
            border: `2px solid ${plan === p.id ? T.gold : T.border}`,
            background: plan === p.id ? "rgba(245,200,66,0.08)" : T.surface,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontWeight: 700 }}>{p.label}</span>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {p.badge && <Badge variant="gold">{p.badge}</Badge>}
                <span style={{ color: T.gold, fontWeight: 700 }}>{p.price}</span>
              </div>
            </div>
            {p.perks.map((pk) => <div key={pk} style={{ fontSize: 12, color: T.muted }}>✓ {pk}</div>)}
          </button>
        ))}
        <p style={{ color: T.muted, fontSize: 12 }}>
          Payments are processed securely by Stripe. You can cancel anytime — your data stays yours.
        </p>
      </div>
    );
  };

  return (
    <div style={{ minHeight: "100vh", padding: 16, background: T.void }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 32, paddingTop: 8, maxWidth: 480, margin: "0 auto" }}>
        <span style={{ display: "flex", alignItems: "center" }}><PawPrint size={22} color={T.cyan} /></span>
        <span className="font-display" style={{ fontSize: 20, fontWeight: 700 }}>BreedHub</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {steps.map((_, i) => (
            <div key={i} style={{ width: i === step ? 24 : 8, height: 8, borderRadius: 4, background: i <= step ? T.cyan : T.border, transition: "all 0.3s" }} />
          ))}
        </div>
      </div>
      <div style={{ maxWidth: 480, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20, padding: "8px 14px", borderRadius: 10, background: type === "breeder" ? "rgba(245,200,66,0.1)" : "rgba(0,212,255,0.1)", border: `1px solid ${type === "breeder" ? "rgba(245,200,66,0.3)" : "rgba(0,212,255,0.3)"}` }}>
          <span style={{ display: "flex", alignItems: "center" }}>{type === "breeder" ? <Trophy size={16} color={T.gold} /> : <PawPrint size={16} color={T.cyan} />}</span>
          <span style={{ fontSize: 13, color: type === "breeder" ? T.gold : T.cyan, fontWeight: 600 }}>
            {type === "breeder" ? "Breeder Account" : "Buyer Account"}
          </span>
        </div>
        <div className="slide-up" key={step}>
          <div className="font-display" style={{ fontSize: 26, fontWeight: 700, marginBottom: 6 }}>{steps[step].title}</div>
          <p style={{ color: T.muted, fontSize: 14, marginBottom: 20 }}>{steps[step].sub}</p>
          <ErrorBanner message={error} />
          <div className="card" style={{ padding: 20, marginBottom: 20 }}>{renderStep()}</div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {step > 0 && (
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)} style={{ flex: 1 }}>Back</Button>
          )}
          <Button variant={isLast ? "gold" : "cyan"} onClick={next} disabled={loading} style={{ flex: 1, justifyContent: "center" }}>
            {loading ? "Redirecting to payment…" : isLast ? (type === "breeder" ? "Start my subscription →" : "Enter BreedHub →") : "Continue"}
          </Button>
        </div>
        {!isLast && type === "buyer" && (
          <button onClick={async () => { await saveBase(); router.push("/app/feed"); }} style={{ display: "block", margin: "12px auto 0", background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13 }}>
            Skip for now
          </button>
        )}
      </div>
    </div>
  );
}