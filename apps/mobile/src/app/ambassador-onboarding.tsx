import { useRouter } from "expo-router";
import * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, ErrorText, Field, Row } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { api } from "@/lib/api";

/**
 * Dedicated Ambassador onboarding.
 *
 * This screen is the Ambassador app's own account-creation path. It does NOT
 * register an ordinary Buyer and then ask an administrator to convert the
 * account: redeeming the invitation calls the backend, which provisions the
 * Ambassador role, permanent complimentary Breeder access, the Ambassador
 * profile, referral infrastructure, and the Stripe Connect state atomically.
 *
 * The client cannot choose a role — it can only present an invitation token.
 *
 * ONBOARDING HER DIRECTLY
 *   The Ambassador build is handed to exactly one person, so it ships a
 *   single-use OPEN invitation in `EXPO_PUBLIC_AMBASSADOR_ENROLLMENT_TOKEN`.
 *   That removes the "paste your code" step: she simply enters her name, her
 *   email and a password of her choosing, and the backend provisions her
 *   account. The token is still a real backend credential — possession of it is
 *   the credential, exactly like an invite link — and it is consumed on first
 *   use, so it is worthless afterwards. Only the AMBASSADOR variant reads it;
 *   the other builds fall back to the manual invitation field.
 */
export default function AmbassadorOnboardingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, signUp, reload } = useAuth();

  const [invite, setInvite] = React.useState("");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  // The dedicated Ambassador build ships a single-use open invitation, so she
  // never has to paste a code. Every other variant — and any build without the
  // variable — keeps the manual invitation field.
  //
  // The variant is tested against the raw environment literal (not the derived
  // `VARIANT` constant) so both sides inline at build time and the minifier folds
  // this expression to the empty string in every non-Ambassador build, dropping
  // the token literal entirely. The token must NOT be extractable from the
  // publicly downloadable Buyer and Breeder APKs.
  const embeddedToken =
    process.env.EXPO_PUBLIC_APP_VARIANT === "AMBASSADOR"
      ? process.env.EXPO_PUBLIC_AMBASSADOR_ENROLLMENT_TOKEN ?? ""
      : "";
  const selfOnboarding = embeddedToken.length > 0;
  /** The token actually presented to the backend. */
  const inviteToken = selfOnboarding ? embeddedToken : invite.trim();

  const activate = async (token: string) => {
    const claim = await api.claimRoleEnrollment(token);
    if (!claim.ok) throw new Error(claim.error ?? "Could not activate this invitation.");
    await reload();
    router.replace("/ambassador");
  };

  const createAccount = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (!inviteToken) throw new Error("Your Ambassador invitation code is required.");
      if (!name.trim()) throw new Error("Please enter your name.");
      if (!email.trim()) throw new Error("Please enter your email address.");
      if (password.length < 8) throw new Error("Password must be at least 8 characters.");

      await signUp(name.trim(), email.trim(), password);

      // Create the shared BreedHub profile, then let the backend grant the role.
      const provisioned = await api.provisionAccount(name.trim());
      if (!provisioned.ok) {
        throw new Error(
          provisioned.error ??
            "Your account was created but could not be initialised. Sign in and enter your invitation code.",
        );
      }

      await activate(inviteToken);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const activateExisting = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (!inviteToken) throw new Error("Your Ambassador invitation code is required.");
      await activate(inviteToken);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.inner, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.logo, { color: theme.gold }]}>BreedHub</Text>
        <Text style={[styles.title, { color: theme.text }]}>Ambassador onboarding</Text>
        <Text style={{ color: theme.muted, fontSize: 13, marginBottom: 16 }}>
          One BreedHub identity with your full Breeder tools plus the Ambassador Center.
        </Text>

        <Card style={{ marginBottom: 16 }}>
          <Bullet theme={theme} text="Ambassador role provisioned by BreedHub's backend" />
          <Bullet theme={theme} text="Permanent complimentary Breeder access — no subscription" />
          <Bullet theme={theme} text="60% of qualifying subscription profit, in an auditable ledger" />
          <Bullet theme={theme} text="Standard and promotional free-month referral links" />
        </Card>

        {selfOnboarding ? null : (
          <Field
            label="Ambassador invitation code"
            value={invite}
            onChangeText={setInvite}
            placeholder="Paste your invitation code"
          />
        )}

        {user ? (
          <>
            <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 10 }}>
              Signed in{user.email ? ` as ${user.email}` : ""}. Activating adds Ambassador and Breeder access to this
              account.
            </Text>
            <Button label="Activate my Ambassador access" onPress={activateExisting} loading={busy} />
          </>
        ) : (
          <>
            <Field label="Your name" value={name} onChangeText={setName} placeholder="Your full name" />
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" />
            <Field label="Password (min 8 chars)" value={password} onChangeText={setPassword} secure />
            <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>
              Use the email address your invitation was sent to — it is bound to that address.
            </Text>
            <Button label="Create Ambassador account" onPress={createAccount} loading={busy} />
          </>
        )}

        {info ? <Text style={{ color: theme.accent, fontSize: 13 }}>{info}</Text> : null}
        <ErrorText>{error}</ErrorText>

        <Row style={styles.linkRow}>
          <Text style={{ color: theme.muted }}>Already an Ambassador?</Text>
          <Text style={{ color: theme.accent, fontWeight: "600" }} onPress={() => router.replace("/login")}>
            Sign in
          </Text>
        </Row>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Bullet({ theme, text }: { theme: ReturnType<typeof useTheme>; text: string }) {
  return (
    <Text style={{ color: theme.text, fontSize: 12.5, marginBottom: 4 }}>• {text}</Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { flexGrow: 1, paddingHorizontal: 24, gap: 8 },
  logo: { fontSize: 30, fontWeight: "800", marginBottom: 4 },
  title: { fontSize: 18, fontWeight: "700", marginBottom: 4 },
  linkRow: { flexDirection: "row", gap: 6, justifyContent: "center", marginTop: 18 },
});
