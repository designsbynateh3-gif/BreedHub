import { useRouter } from "expo-router";
import * as React from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ErrorText, Field } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

export default function LoginScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      router.replace("/home");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Login failed");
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
        <Text style={[styles.title, { color: theme.text }]}>Sign in</Text>
        <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" />
        <Field label="Password" value={password} onChangeText={setPassword} secure />
        <ErrorText>{error}</ErrorText>
        <Button label="Sign in" onPress={submit} loading={busy} />
        <View style={styles.linkRow}>
          <Text style={{ color: theme.muted }}>No account yet?</Text>
          <Text style={{ color: theme.accent, fontWeight: "600" }} onPress={() => router.replace("/signup")}>
            Create one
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