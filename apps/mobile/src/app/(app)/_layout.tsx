import { Redirect, Tabs } from "expo-router";
import { ActivityIndicator, StyleSheet, View, type ColorValue } from "react-native";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { visibleTabs, ALL_SECTION_IDS } from "@/lib/nav";
import { Icon, type IconName } from "@/lib/icons";

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});

function TabIcon({ glyph, color, size }: { glyph: IconName; color: ColorValue; size: number }) {
  return <Icon name={glyph} size={size} color={color as string} />;
}

/**
 * Role-first tabs derived from the shared navigation config. The variant
 * (build identity) only sets the default ordering; entitlements come from the
 * backend profile/entitlements, so the same build adapts to whoever signs in
 * and no build identity ever grants permissions.
 */
export default function AppLayout() {
  const { ready, profileReady, session, profile, hasBreeder, hasAmbassador, isAdmin } = useAuth();
  const theme = useTheme();

  // Wait for BOTH the session and the profile/entitlements before rendering the
  // shell — otherwise a signed-in user briefly sees buyer tabs before their real
  // role arrives.
  if (!ready || !profileReady) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }
  if (!session) return <Redirect href="/login" />;

  // A brand-new account gets the one short, skippable onboarding screen instead
  // of a Home that knows nothing about them. The website enforces the same gate,
  // so a mobile-first signup is consistent everywhere.
  if (profile && profile.onboarded === false) return <Redirect href="/onboarding" />;

  const tabs = visibleTabs(
    { hasBreeder, hasAmbassador, hasAdmin: isAdmin },
    process.env.EXPO_PUBLIC_APP_VARIANT === "ADMIN" || process.env.EXPO_PUBLIC_APP_VARIANT === "AMBASSADOR" ? 6 : 5
  );

  const primaryNames = new Set<string>(tabs.map((t) => (t.id === "feed" ? "discover" : t.id)));

  /**
   * Route files that are NOT primary tabs must each be declared with
   * `href: null`. expo-router turns every undeclared route in this group into a
   * tab, so a route that fell out of the cap (Profile and Discover in the Admin
   * build) previously appeared in the tab bar with no icon — looking broken.
   */
  const hiddenRoutes = [
    ...ALL_SECTION_IDS.filter((id) => !primaryNames.has(id)),
    "inquire",
    "settings",
    "user/[id]",
    "dog/[id]",
    "listing/[id]",
    "chat/[id]",
  ];

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: { backgroundColor: theme.card, borderTopColor: theme.border },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.id}
          name={t.id === "feed" ? "discover" : t.id}
          options={{
            title: t.label,
            tabBarIcon: (p) => <TabIcon glyph={t.icon} {...p} />,
          }}
        />
      ))}

      {/* Screens not in the primary tab bar stay routable (deep links, Home
          shortcuts, notifications) but are hidden from the tab bar. */}
      {hiddenRoutes.map((name) => (
        <Tabs.Screen key={name} name={name} options={{ href: null }} />
      ))}
    </Tabs>
  );
}
