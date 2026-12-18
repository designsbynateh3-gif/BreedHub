"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser, normalizeInterests, DEFAULT_BREEDER_PRICE_MONTHLY_USD } from "@breedhub/shared";
import {
  T,
  Card,
  Button,
  Input,
  Field,
  Textarea,
  Toggle,
  Chip,
  Badge,
  Modal,
  ErrorBanner,
  useToast,
  ToastBanner,
  SectionHeader,
} from "@breedhub/ui";
import { useAuthUser, useCurrentProfile, useMyEntitlement } from "@/lib/hooks";

const DISTANCE_OPTIONS: Array<{ label: string; miles: number }> = [
  { label: "25 mi", miles: 25 },
  { label: "50 mi", miles: 50 },
  { label: "100 mi", miles: 100 },
  { label: "Anywhere", miles: 1000 },
];

const SUGGESTED_INTERESTS = [
  "French Bulldog",
  "Golden Retriever",
  "German Shepherd",
  "Dachshund",
  "Poodle",
  "Rottweiler",
  "Labrador Retriever",
  "Siberian Husky",
  "Corgi",
  "Beagle",
];

export default function SettingsSection() {
  const router = useRouter();
  const { user } = useAuthUser();
  const { data: profile, refresh } = useCurrentProfile();
  const { data: ent } = useMyEntitlement();
  const { toast, show } = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [distance, setDistance] = useState(DISTANCE_OPTIONS[1].miles);
  const [notifRealtime, setNotifRealtime] = useState(true);
  const [privacyPublic, setPrivacyPublic] = useState(true);

  // The profile loads asynchronously. Seeding form state from `profile?.x ?? ""`
  // meant the fields rendered EMPTY until it arrived and then never updated —
  // so saving could silently blank the user's own display name. Seed only once
  // per profile load, and never overwrite edits the user has already made.
  const seededFor = useRef<string | null>(null);
  useEffect(() => {
    if (!profile || seededFor.current === profile.id) return;
    seededFor.current = profile.id;
    setDisplayName(profile.display_name ?? "");
    setBio(profile.bio ?? "");
    setLocation(profile.location ?? "");
    setInterests(profile.interests ?? []);
    setDistance(profile.browsing_distance_miles ?? 50);
    const notification = (profile.notification_settings ?? {}) as Record<string, boolean>;
    const privacy = (profile.privacy_settings ?? {}) as Record<string, boolean>;
    setNotifRealtime(notification.realtime !== false);
    setPrivacyPublic(privacy.public_profile !== false);
  }, [profile]);

  const save = async () => {
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      const trimmedName = displayName.trim();
      if (!trimmedName) throw new Error("Display name can't be empty.");

      const client = getSupabaseBrowser();
      const { error: updateError } = await client
        .from("profiles")
        .update({
          display_name: trimmedName,
          bio: bio.trim() || null,
          location: location.trim() || null,
          // Discovery preferences — consumed by the website and every app.
          interests: normalizeInterests(interests),
          browsing_distance_miles: distance,
          notification_settings: { realtime: notifRealtime },
          privacy_settings: { public_profile: privacyPublic },
        })
        .eq("id", user.id);
      if (updateError) throw new Error(updateError.message);
      show("Settings saved ✓");
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  /* ── Password change ─────────────────────────────────────────────────── */
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwd, setPwd] = useState("");
  const [pwdConfirm, setPwdConfirm] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  const changePassword = async () => {
    setPwdError(null);
    if (pwd.length < 8) return setPwdError("Use at least 8 characters.");
    if (pwd !== pwdConfirm) return setPwdError("The two passwords don't match.");
    setPwdBusy(true);
    const client = getSupabaseBrowser();
    const { error: authError } = await client.auth.updateUser({ password: pwd });
    setPwdBusy(false);
    if (authError) return setPwdError(authError.message);
    setPwd("");
    setPwdConfirm("");
    setPwdOpen(false);
    show("Password updated ✓");
  };

  /* ── Account deletion ────────────────────────────────────────────────── */
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deleteAccount = async () => {
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: deleteConfirm.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not delete your account.");
      await getSupabaseBrowser().auth.signOut();
      router.replace("/?deleted=1");
    } catch (e) {
      setDeleteError((e as Error).message);
      setDeleteBusy(false);
    }
  };

  if (!profile) {
    return (
      <div style={{ maxWidth: 560 }}>
        <SectionHeader title="Settings" sub="Account preferences" />
        <Card className="shimmer" style={{ height: 320 }} />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <SectionHeader title="Settings" sub="Account preferences" />

      <Card style={{ padding: 20 }}>
        <ErrorBanner message={error} />
        <div style={{ display: "grid", gap: 14 }}>
          <Field label="Display name">
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </Field>
          <Field label="Location" hint="City and state help buyers and breeders find you.">
            <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, State" />
          </Field>
          <Field label="Bio">
            <Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell the community about yourself" />
          </Field>
          <Button variant="cyan" onClick={save} disabled={saving} className="btn-block">
            {saving ? "Saving…" : "Save settings"}
          </Button>
        </div>
      </Card>

      {/* Discovery preferences — these actually drive Discover, not just a label. */}
      <Card style={{ padding: 20, marginTop: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Your interests</div>
        <p style={{ fontSize: 12.5, color: T.muted, marginBottom: 12 }}>
          We use these to put matching dogs, litters, and breeders first in Discover. They are saved
          to your account, so they apply on every BreedHub app.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          {SUGGESTED_INTERESTS.map((b) => (
            <Chip
              key={b}
              active={interests.includes(b.toLowerCase())}
              onClick={() =>
                setInterests((cur) =>
                  cur.includes(b.toLowerCase()) ? cur.filter((x) => x !== b.toLowerCase()) : [...cur, b.toLowerCase()],
                )
              }
            >
              {b}
            </Chip>
          ))}
        </div>
        <Field label="Something else?" hint="Separate multiple breeds with commas.">
          <Input
            value={interests.filter((i) => !SUGGESTED_INTERESTS.map((s) => s.toLowerCase()).includes(i)).join(", ")}
            onChange={(e) => {
              const custom = e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
              const chosenFromList = interests.filter((i) =>
                SUGGESTED_INTERESTS.map((s) => s.toLowerCase()).includes(i),
              );
              setInterests(normalizeInterests([...chosenFromList, ...custom]));
            }}
            placeholder="e.g. Bernese Mountain Dog, Corgi"
          />
        </Field>
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>How far should we look?</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {DISTANCE_OPTIONS.map((d) => (
              <Chip key={d.label} active={distance === d.miles} onClick={() => setDistance(d.miles)}>
                {d.label}
              </Chip>
            ))}
          </div>
        </div>
        <Button variant="ghost" onClick={save} disabled={saving} style={{ marginTop: 16 }}>
          {saving ? "Saving…" : "Save preferences"}
        </Button>
      </Card>

      <Card style={{ padding: 20, marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0" }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Realtime notifications</div>
            <div style={{ color: T.muted, fontSize: 12 }}>In-app updates when something happens</div>
          </div>
          <Toggle on={notifRealtime} onChange={setNotifRealtime} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderTop: `1px solid ${T.border}` }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Public profile</div>
            <div style={{ color: T.muted, fontSize: 12 }}>Let other members find you</div>
          </div>
          <Toggle on={privacyPublic} onChange={setPrivacyPublic} />
        </div>
        <Button variant="ghost" onClick={save} disabled={saving} style={{ marginTop: 12 }}>
          Save notifications &amp; privacy
        </Button>
      </Card>

      <Card style={{ padding: 20, marginTop: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Your plan</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
          <Badge variant={ent?.hasBreeder ? "green" : "muted"}>
            {ent?.hasBreeder ? "Breeder access" : "Free account"}
          </Badge>
          {ent?.promoActive && <Badge variant="gold">Free month active</Badge>}
          {ent?.hasAmbassador && <Badge variant="violet">Ambassador</Badge>}
          {ent?.hasAdmin && <Badge variant="violet">Admin</Badge>}
        </div>
        <p style={{ fontSize: 12.5, color: T.muted, marginBottom: 12 }}>
          {ent?.hasBreeder
            ? "You can create dogs, litters, and marketplace listings."
            : `Buyers use BreedHub free forever. Breeder accounts are $${DEFAULT_BREEDER_PRICE_MONTHLY_USD}/month and include dog, litter, and listing tools.`}
        </p>
        {ent?.hasBreeder ? (
          <Link href="/app/breeder-center">
            <Button variant="ghost">Open Breeder Center</Button>
          </Link>
        ) : (
          <Link href="/onboarding?type=breeder">
            <Button variant="gold">Become a Breeder</Button>
          </Link>
        )}
      </Card>

      <Card style={{ padding: 20, marginTop: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Security</div>
        <Button variant="ghost" onClick={() => setPwdOpen(true)}>Change password</Button>
        <p style={{ fontSize: 12, color: T.muted, marginTop: 8 }}>
          Signed in as <strong style={{ color: T.text }}>{user?.email}</strong>
        </p>
      </Card>

      <Card style={{ padding: 20, marginTop: 16, borderColor: "rgba(255,77,106,0.4)" }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Delete account</div>
        <p style={{ fontSize: 12.5, color: T.muted, marginBottom: 12 }}>
          Permanently delete your BreedHub account along with your dogs, litters, listings, posts,
          messages, and saved items. This can&apos;t be undone.
        </p>
        <Button variant="danger" onClick={() => setDeleteOpen(true)}>Delete my account</Button>
      </Card>

      <Modal open={pwdOpen} onClose={() => setPwdOpen(false)}>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Change password</div>
        <p style={{ fontSize: 13, color: T.muted, marginBottom: 16 }}>
          Choose a new password for {user?.email}. You&apos;ll stay signed in on this device.
        </p>
        <ErrorBanner message={pwdError} />
        <div style={{ display: "grid", gap: 12 }}>
          <Field label="New password"><Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="At least 8 characters" /></Field>
          <Field label="Confirm new password"><Input type="password" value={pwdConfirm} onChange={(e) => setPwdConfirm(e.target.value)} placeholder="Repeat password" /></Field>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setPwdOpen(false)} style={{ flex: 1, justifyContent: "center" }}>Cancel</Button>
          <Button variant="cyan" onClick={changePassword} disabled={pwdBusy} style={{ flex: 1, justifyContent: "center" }}>
            {pwdBusy ? "Updating…" : "Update password"}
          </Button>
        </div>
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)}>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Delete your account?</div>
        <p style={{ fontSize: 13, color: T.muted, marginBottom: 16 }}>
          This removes your BreedHub account and everything on it. Type{" "}
          <strong style={{ color: T.text }}>{profile.handle}</strong> or your email to confirm.
        </p>
        <ErrorBanner message={deleteError} />
        <Input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder={profile.handle} />
        <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setDeleteOpen(false)} style={{ flex: 1, justifyContent: "center" }}>Keep my account</Button>
          <Button variant="danger" onClick={deleteAccount} disabled={deleteBusy || !deleteConfirm.trim()} style={{ flex: 1, justifyContent: "center" }}>
            {deleteBusy ? "Deleting…" : "Delete forever"}
          </Button>
        </div>
      </Modal>

      {toast && <ToastBanner message={toast} />}
    </div>
  );
}
