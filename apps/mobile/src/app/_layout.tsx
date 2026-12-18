import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as React from "react";
import { AuthProvider } from "@/lib/auth";
import { captureInitialReferral, watchReferralLinks } from "@/lib/referral-link";

export default function RootLayout() {
  // Capture referral links as early as possible. The token is persisted so it
  // still applies after signup (and after email confirmation, if that is on).
  React.useEffect(() => {
    void captureInitialReferral();
    return watchReferralLinks(() => undefined);
  }, []);

  return (
    <AuthProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
        {/* One short, skippable personalization step for every new account. */}
        <Stack.Screen name="onboarding" />
        {/* The Ambassador app's dedicated onboarding: creates the account and
            has the backend provision the Ambassador + Breeder roles. */}
        <Stack.Screen name="ambassador-onboarding" />
        <Stack.Screen name="(app)" />
      </Stack>
    </AuthProvider>
  );
}