import * as React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, ErrorText, Field, Row, RoleBadge, Subtitle, Title } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

export default function ProfileScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { profile, user, role, signOut, reload } = useAuth();
  const [displayName, setDisplayName] = React.useState(profile?.display_name ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const save = async () => {
    if (!profile?.id) return;
    setError(null);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: displayName.trim() || profile.display_name, updated_at: new Date().toISOString() })
      .eq("id", profile.id);
    if (error) setError(error.message);
    else setSaved(true);
  };

  return (
    <ScrollView style={{ backgroundColor: theme.bg }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
      <Title>Your profile</Title>
      <Card>
        <Row>
          <View style={styles.avatar}>
            <Text style={{ fontSize: 28, color: theme.text }}>{(profile?.display_name ?? "?")[0]?.toUpperCase()}</Text>
          </View>
          <View>
            <Title>{profile?.display_name}</Title>
            <Subtitle>@{profile?.handle}</Subtitle>
          </View>
        </Row>
        <RoleBadge role={role} />
        {/* Email comes from the auth session — it is not a client-readable
            profile column (PII). */}
        <Subtitle style={{ marginTop: 8 }}>{user?.email}</Subtitle>
      </Card>

      <Card>
        <Field label="Display name" value={displayName} onChangeText={setDisplayName} autoCapitalize="words" />
        {saved && <Text style={{ color: theme.accent }}>Saved</Text>}
        <ErrorText>{error}</ErrorText>
        <Button label="Save changes" onPress={save} variant="ghost" />
      </Card>

      <Button label="Sign out" onPress={signOut} variant="danger" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 80, gap: 10 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#242B38",
    alignItems: "center",
    justifyContent: "center",
  },
});