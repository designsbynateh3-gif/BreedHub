import { useRouter } from "expo-router";
import * as React from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ErrorText, Field } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { validateReferralInput } from "@breedhub/shared";
import {
  clearStoredReferralToken,
  getStoredReferralToken,
  markAccountProvisioned,
  storeReferralToken,
} from "@/lib/referral-link";

export default function SignupScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signUp } = useAuth();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [referral, setReferral] = React.useState("");
  const [capturedFromLink, setCapturedFromLink] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Prefill a referral captured from a shared link (scheme or web URL).
  React.useEffect(() => {
    getStoredReferralToken().then((token) => {
      if (token) {
        setReferral(token);
        setCapturedFromLink(true);
      }
    });
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (!name.trim()) throw new Error("Please enter your name.");
      const code = referral.trim();
      if (code && !validateReferralInput(code)) {
        throw new Error("That referral code doesn't look right — check it and try again.");
      }

      // Store before signup so referral attribution survives the whole flow,
      // including the email-confirmation case.
      if (code) await storeReferralToken(code);

      // `signUp` throws on failure (Supabase error surfaced by the auth lib).
      await signUp(name.trim(), email.trim(), password);

      const { data: session } = await supabase.auth.getSession();

      if (session.session?.user) {
        // Attribute the referral now; the account is already usable.
        const provisioned = await api.provisionAccount(name.trim(), code || null);
        if (provisioned.ok) {
          await markAccountProvisioned(session.session.user.id);
          if (code) await clearStoredReferralToken();
        }
        // Straight into the short personalization step, then the app.
        router.replace("/onboarding");
      } else {
        setInfo(
          "Account created. Check your inbox to confirm your email, then sign in — your referral code is saved and will be applied automatically.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Signup failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.inner, { paddingTop: insets.top + 48 }]}>
        <Text style={[styles.logo, { color: theme.accent }]}>BreedHub</Text>
        <Text style={[styles.title, { color: theme.text }]}>Create account</Text>
        <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" placeholder="Jane Doe" />
        <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" />
        <Field label="Password (min 8 chars)" value={password} onChangeText={setPassword} secure />
        <Field
          label="Referral code (optional — get 1 free month)"
          value={referral}
          onChangeText={setReferral}
          placeholder="e.g. DESTINYW-FREE1M"
        />
        {capturedFromLink && referral ? (
          <Text style={{ color: theme.gold, fontSize: 12 }}>
            Referral code captured from your invite link.
          </Text>
        ) : null}
        {info && <Text style={{ color: theme.muted, fontSize: 13 }}>{info}</Text>}
        <ErrorText>{error}</ErrorText>
        <Button label="Create account" onPress={submit} loading={busy} />
        <View style={styles.linkRow}>
          <Text style={{ color: theme.muted }}>Already have an account?</Text>
          <Text style={{ color: theme.accent, fontWeight: "600" }} onPress={() => router.replace("/login")}>
            Sign in
          </Text>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { flex: 1, paddingHorizontal: 24, gap: 10 },
  logo: { fontSize: 30, fontWeight: "800", marginBottom: 8 },
  title: { fontSize: 17, marginBottom: 16, fontWeight: "600" },
  linkRow: { flexDirection: "row", gap: 6, justifyContent: "center", marginTop: 18 },
});
