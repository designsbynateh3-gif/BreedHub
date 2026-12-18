import { Redirect } from "expo-router";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { VARIANT } from "@/lib/nav";

export default function Index() {
  const { ready, session } = useAuth();
  const theme = useTheme();
  if (!ready) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }
  if (session) {
    return <Redirect href="/home" />;
  }
  // The Ambassador app has its own onboarding: creating Juvie's account is what
  // provisions the Ambassador role and her complimentary Breeder access, so a
  // signed-out Ambassador-app user is sent there rather than to generic signup.
  return <Redirect href={VARIANT === "AMBASSADOR" ? "/ambassador-onboarding" : "/login"} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
