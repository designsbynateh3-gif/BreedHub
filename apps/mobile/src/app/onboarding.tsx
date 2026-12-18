import { useRouter } from "expo-router";
import * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Chip, ErrorText, Field, Row, Title } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import { normalizeInterests } from "@breedhub/shared";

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

/**
 * Buyer onboarding — deliberately ONE short screen.
 *
 * A new account must reach a useful, personalized BreedHub without being walked
 * through a multi-step funnel, and it must be skippable. Whatever is chosen here
 * is written to the canonical `profiles` row (interests, location, browsing
 * distance) so the website and every other app see the same personalization —
 * and so none of these questions is decorative.
 *
 * The screen is also the "Personalize discovery" destination from Settings: when
 * the profile is already onboarded it prefills the current values and saves
 * changes instead of re-running onboarding.
 */
export default function OnboardingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { profile, user, reload, hasAmbassador } = useAuth();

  const revisiting = profile?.onboarded === true;

  const [interests, setInterests] = React.useState<string[]>([]);
  const [location, setLocation] = React.useState("");
  const [distance, setDistance] = React.useState(50);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const seededFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!profile?.id || seededFor.current === profile.id) return;
    seededFor.current = profile.id;
    setInterests(profile.interests ?? []);
    setLocation(profile.location ?? "");
    setDistance(profile.browsing_distance_miles ?? 50);
  }, [profile]);

  const toggle = (breed: string) => {
    const value = breed.toLowerCase();
    setInterests((cur) => (cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value]));
  };

  const finish = async (skip: boolean) => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const patch: Record<string, unknown> = {
        onboarded: true,
        browsing_distance_miles: distance,
        updated_at: new Date().toISOString(),
      };
      if (!skip) {
        patch.interests = normalizeInterests(interests);
        const trimmed = location.trim();
        if (trimmed) patch.location = trimmed;
      }

      const { error: updateError } = await supabase.from("profiles").update(patch as never).eq("id", user.id);
      if (updateError) throw new Error(updateError.message);

      await reload();
      // Juvie lands in her Ambassador Center; everyone else in the app.
      router.replace(hasAmbassador ? "/ambassador" : "/home");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your preferences.");
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.inner, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.logo, { color: theme.accent }]}>BreedHub</Text>
        <Title>{revisiting ? "Personalize discovery" : "Welcome to BreedHub"}</Title>
        <Text style={{ color: theme.muted, fontSize: 13.5, marginBottom: 18 }}>
          {revisiting
            ? "Update the breeds you care about and how far you'll travel. Everything is saved to your account, so it applies on the website and every app."
            : "Two quick questions — you can change or skip them anytime."}
        </Text>

        <Card style={{ marginBottom: 14 }}>
          <Text style={{ color: theme.text, fontWeight: "700", marginBottom: 4 }}>What breeds interest you?</Text>
          <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 10 }}>
            We&apos;ll put matching dogs, litters, and breeders first.
          </Text>
          <View style={styles.chipWrap}>
            {SUGGESTED_INTERESTS.map((b) => (
              <Chip key={b} label={b} active={interests.includes(b.toLowerCase())} onPress={() => toggle(b)} />
            ))}
          </View>
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <Text style={{ color: theme.text, fontWeight: "700", marginBottom: 10 }}>Where should we look?</Text>
          <Field
            label="Location"
            value={location}
            onChangeText={setLocation}
            autoCapitalize="words"
            placeholder="City, State or ZIP"
          />
          <View style={{ marginTop: 12 }}>
            <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 8 }}>How far will you travel?</Text>
            <Row style={{ flexWrap: "wrap", gap: 8 }}>
              {DISTANCE_OPTIONS.map((d) => (
                <Chip key={d.label} label={d.label} active={distance === d.miles} onPress={() => setDistance(d.miles)} />
              ))}
            </Row>
          </View>
        </Card>

        <ErrorText>{error}</ErrorText>

        <Button
          label={revisiting ? "Save changes" : "Start exploring"}
          onPress={() => finish(false)}
          loading={busy}
        />
        {!revisiting && (
          <Button label="Skip for now" variant="ghost" onPress={() => finish(true)} disabled={busy} />
        )}

        <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: "center", marginTop: 14 }}>
          You can revisit this any time from Settings.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { flexGrow: 1, paddingHorizontal: 22, gap: 6 },
  logo: { fontSize: 26, fontWeight: "800", marginBottom: 12 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
