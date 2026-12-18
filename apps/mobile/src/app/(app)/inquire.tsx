import * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Row, Subtitle, Title } from "@/components/ui";
import { api } from "@/lib/api";
import { useTheme } from "@/lib/theme";

/**
 * Send an inquiry about a listing, dog, or litter.
 *
 * The website has the same dialog; both write the same `marketplace_inquiries`
 * row and the database links the canonical conversation, so the breeder sees
 * one inquiry and one thread no matter which client the buyer used.
 */
export default function InquireScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{
    breederId?: string;
    listingId?: string;
    dogId?: string;
    litterId?: string;
    subject?: string;
    breeder?: string;
  }>();

  const breederId = String(params.breederId ?? "");
  const subject = String(params.subject ?? "this dog");
  const [message, setMessage] = React.useState(
    `Hi! I'm interested in ${subject}. Could you tell me more about availability, health testing, and what's included?`,
  );
  const [phone, setPhone] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    if (!breederId) {
      setError("This inquiry is missing its breeder. Go back and try again.");
      return;
    }
    if (message.trim().length < 10) {
      setError("Add a little more detail so the breeder can respond usefully.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.sendMarketplaceInquiry({
      breederId,
      listingId: params.listingId ? String(params.listingId) : null,
      dogId: params.dogId ? String(params.dogId) : null,
      litterId: params.litterId ? String(params.litterId) : null,
      message,
      phone,
    });
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    if (result.conversationId) router.replace(`/chat/${result.conversationId}`);
    else router.replace("/inquiries");
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
        <Title>Send an inquiry</Title>
        <Subtitle>
          About {subject}
          {params.breeder ? ` · ${params.breeder}` : ""}
        </Subtitle>

        <Card>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Your message</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            multiline
            placeholderTextColor={theme.muted}
            style={[styles.input, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
          />

          <Text style={{ color: theme.muted, fontSize: 12, marginTop: 12, marginBottom: 6 }}>
            Best phone number (optional)
          </Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="So the breeder can arrange a visit or pickup"
            placeholderTextColor={theme.muted}
            style={[styles.single, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
          />

          {error ? <Text style={{ color: theme.danger, marginTop: 12 }}>{error}</Text> : null}

          <Text style={{ color: theme.muted, fontSize: 11, marginTop: 14, lineHeight: 16 }}>
            BreedHub is a marketplace and discovery platform, not a veterinary service. Always verify health
            testing and registration directly with the breeder.
          </Text>

          <Row style={{ marginTop: 14, gap: 8 }}>
            <Button label="Send inquiry" onPress={submit} loading={busy} />
            <Button label="Cancel" variant="ghost" onPress={() => router.back()} />
          </Row>
        </Card>

        <Subtitle>You can track the breeder&apos;s response under Inquiries.</Subtitle>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 60, gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    minHeight: 110,
    textAlignVertical: "top",
  },
  single: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
});
