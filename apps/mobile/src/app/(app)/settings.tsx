import * as React from "react";
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Button, Card, Chip, Field, Row, Subtitle, Title, Badge, SectionHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import { api } from "@/lib/api";
import { normalizeInterests, webBaseUrl } from "@breedhub/shared";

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
  "Labrador Retriever",
  "Corgi",
  "Beagle",
];

/**
 * Settings — the same account controls as the website: display name, kennel
 * name, bio, location, notification and privacy toggles, subscription state,
 * and sign out. Everything writes to the single canonical profile row.
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { profile, user, role, signOut, reload, promoActive } = useAuth();
  const [displayName, setDisplayName] = React.useState("");
  const [kennel, setKennel] = React.useState("");
  const [bio, setBio] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [interests, setInterests] = React.useState<string[]>([]);
  const [distance, setDistance] = React.useState(50);
  const [saving, setSaving] = React.useState(false);
  const [sub, setSub] = React.useState<{ status?: string; plan?: string; current_period_end?: string | null } | null>(null);

  // The profile arrives asynchronously. Seeding from `profile?.x ?? ""` left the
  // fields blank and then never updated them, so "Save" could silently erase the
  // user's own display name. Seed once per loaded profile instead.
  const seededFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!profile?.id || seededFor.current === profile.id) return;
    seededFor.current = profile.id;
    setDisplayName(profile.display_name ?? "");
    setKennel(profile.kennel_name ?? "");
    setBio(profile.bio ?? "");
    setLocation(profile.location ?? "");
    setInterests(profile.interests ?? []);
    setDistance(profile.browsing_distance_miles ?? 50);
  }, [profile]);

  const toggleInterest = (breed: string) => {
    const value = breed.toLowerCase();
    setInterests((cur) => (cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value]));
  };

  const notifSettings = (profile?.notification_settings ?? {}) as Record<string, boolean>;
  const privacySettings = (profile?.privacy_settings ?? {}) as Record<string, boolean>;

  const [showLikes, setShowLikes] = React.useState<boolean>(notifSettings.likes !== false);
  const [showMessages, setShowMessages] = React.useState<boolean>(notifSettings.messages !== false);
  const [privateProfile, setPrivateProfile] = React.useState<boolean>(privacySettings.private_profile === true);

  React.useEffect(() => {
    if (profile?.id) api.fetchMySubscription(profile.id).then(setSub);
  }, [profile?.id]);

  const save = async () => {
    if (!profile?.id) return;
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: displayName.trim() || profile.display_name,
        kennel_name: kennel.trim() || null,
        bio: bio.trim() || null,
        location: location.trim() || null,
        // Discovery preferences — the same columns the website reads, so
        // personalization follows the account rather than the device.
        interests: normalizeInterests(interests),
        browsing_distance_miles: distance,
        notification_settings: { ...notifSettings, likes: showLikes, messages: showMessages },
        privacy_settings: { ...privacySettings, private_profile: privateProfile },
        updated_at: new Date().toISOString(),
      })
      .eq("id", profile.id);
    setSaving(false);
    if (error) Alert.alert("Could not save", error.message);
    else {
      Alert.alert("Saved", "Your profile is updated everywhere instantly.");
      await reload();
    }
  };

  const manageBilling = async () => {
    const webUrl = webBaseUrl();
    void Linking.openURL(`${webUrl}/app/settings?tab=subscription`);
  };

  // Becoming a Breeder happens in the browser so Stripe Checkout stays on the
  // web app (no card details ever touch the mobile client). It upgrades the SAME
  // account, and the app picks the new entitlement up via `reload`/auth state.
  const startBreederUpgrade = async () => {
    const webUrl = webBaseUrl();
    await Linking.openURL(`${webUrl}/onboarding?type=breeder`);
  };

  return (
    <ScrollView style={{ backgroundColor: theme.bg, flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}>
      <Title style={{ fontSize: 22 }}>Settings</Title>
      {/* Email comes from the auth session — it is not a client-readable
          profile column (PII). */}
      <Subtitle>Signed in as {user?.email}</Subtitle>

      <SectionHeader title="Profile" subtitle="Visible on your public profile" />
      <Card>
        <Field label="Display name" value={displayName} onChangeText={setDisplayName} autoCapitalize="words" />
        <Field label="Kennel name (breeders)" value={kennel ?? ""} onChangeText={setKennel} autoCapitalize="words" />
        <Field label="Location" value={location ?? ""} onChangeText={setLocation} />
        <Field label="Bio" value={bio ?? ""} onChangeText={setBio} />
        <Button label={saving ? "Saving…" : "Save changes"} onPress={save} loading={saving} />
      </Card>

      <SectionHeader title="Your interests" subtitle="Used to personalize Discover everywhere" />
      <Card>
        <Row style={{ flexWrap: "wrap", gap: 8 }}>
          {SUGGESTED_INTERESTS.map((b) => (
            <Chip key={b} label={b} active={interests.includes(b.toLowerCase())} onPress={() => toggleInterest(b)} />
          ))}
        </Row>
        <View style={{ marginTop: 12 }}>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>How far should we look?</Text>
          <Row style={{ flexWrap: "wrap", gap: 8 }}>
            {DISTANCE_OPTIONS.map((d) => (
              <Chip key={d.label} label={d.label} active={distance === d.miles} onPress={() => setDistance(d.miles)} />
            ))}
          </Row>
        </View>
        <Button label="Save preferences" variant="ghost" onPress={save} loading={saving} />
        <Button
          label="Open personalization"
          variant="ghost"
          onPress={() => router.push("/onboarding")}
        />
      </Card>

      <SectionHeader title="Notifications" subtitle="Synced across web and apps" />
      <Card>
        <Row style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <Text style={{ color: theme.text }}>Like notifications</Text>
          <Switch value={showLikes} onValueChange={setShowLikes} trackColor={{ true: theme.accent }} />
        </Row>
        <Row style={{ justifyContent: "space-between" }}>
          <Text style={{ color: theme.text }}>Message notifications</Text>
          <Switch value={showMessages} onValueChange={setShowMessages} trackColor={{ true: theme.accent }} />
        </Row>
      </Card>

      <SectionHeader title="Privacy" />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ color: theme.text }}>Private profile</Text>
            <Subtitle>Limit your profile visibility across BreedHub.</Subtitle>
          </View>
          <Switch value={privateProfile} onValueChange={setPrivateProfile} trackColor={{ true: theme.accent }} />
        </Row>
      </Card>

      <SectionHeader title="Subscription" />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: "600" }}>
              {role === "buyer" ? "BreedHub Free (Dog Lover)" : `BreedHub ${role}`}
            </Text>
            {sub?.status ? (
              <Row style={{ gap: 6, marginTop: 4 }}>
                <Badge label={sub.status.replace(/_/g, " ")} variant={sub.status === "active" || sub.status === "trialing" ? "green" : "gold"} />
                {sub.current_period_end ? <Subtitle>renews {new Date(sub.current_period_end).toLocaleDateString()}</Subtitle> : null}
              </Row>
            ) : promoActive ? (
              <Row style={{ gap: 6, marginTop: 4 }}>
                <Badge label="Free month active" variant="gold" />
              </Row>
            ) : (
              <Subtitle>No active subscription — buyers are always free.</Subtitle>
            )}
          </View>
        </Row>
        {role === "buyer" ? (
          <>
            <Subtitle style={{ marginBottom: 8 }}>
              Breeders unlock dogs, litters, listings, inquiries, and BreedMatch. It uses this same
              account — no second signup.
            </Subtitle>
            <Button label="Become a Breeder" variant="gold" onPress={startBreederUpgrade} />
          </>
        ) : (
          <Button label="Manage billing on the web" variant="ghost" onPress={manageBilling} />
        )}
      </Card>

      <Button label="Sign out" variant="danger" onPress={signOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 6 },
});
