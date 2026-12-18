import * as React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Linking, Share, Alert } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { Icon } from "@/lib/icons";
import { Button, Card, EmptyState, Row, Subtitle, Title, Badge } from "@/components/ui";
import { formatMoney, ageFromBirthDate, webBaseUrl } from "@breedhub/shared";
import type { DogView, BreedingProfileView } from "@/lib/api";

export default function DogDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { user, profile, hasBreeder, isAdmin } = useAuth();
  const [dog, setDog] = React.useState<DogView | null>(null);
  const [profile2, setProfile2] = React.useState<BreedingProfileView | null>(null);
  const [media, setMedia] = React.useState<Array<{ id: string; kind: string; url: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [inquiryMsg, setInquiryMsg] = React.useState("");

  React.useEffect(() => {
    if (!id) return;
    const dogId = String(id);
    api.fetchDog(dogId).then((d) => { setDog(d); setLoading(false); });
    api.fetchBreedingProfile(dogId).then((p) => setProfile2(p));
    api.fetchDogMedia(dogId).then(setMedia);
  }, [id]);

  const handleMessage = async () => {
    if (!dog) return;
    const result = await api.startMessage(dog.owner_id, `I'm interested in your dog "${dog.name}" (${dog.sex}, ${dog.breed_text ?? "unknown breed"})`, "dog", dog.id);
    if (result?.conversationId) {
      router.push(`/chat/${result.conversationId}`);
    }
  };

  const handleInquiry = async () => {
    if (!dog || !profile) return;
    Alert.alert("Breeding Inquiry", "Send a breeding inquiry request to the breeder? This will start a conversation.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send",
        onPress: async () => {
          const { supabase } = await import("@/lib/supabase");
          const { data: session } = await supabase.auth.getSession();
          const me = session.session?.user?.id;
          if (me) {
            await supabase.from("breeding_inquiries").insert({
              requesting_breeder_id: me,
              receiving_breeder_id: dog.owner_id,
              proposed_dog_id: dog.id,
              message: inquiryMsg || `I'm interested in breeding with "${dog.name}".`,
              availability: dog.availability,
              proposed_fee_cents: dog.breeding_fee_cents ?? null,
              status: "pending",
            });
          }
          const result = await api.startMessage(dog.owner_id, inquiryMsg || `I'm interested in breeding with "${dog.name}".`, "breeding_inquiry", dog.id);
          if (result?.conversationId) {
            router.push(`/chat/${result.conversationId}`);
          }
        },
      },
    ]);
  };

  const handleShare = async () => {
    if (!dog) return;
    const webUrl = webBaseUrl();
    await Share.share({ message: `${dog.name} – ${dog.breed_text ?? "unknown breed"}\n${webUrl}/dogs/${dog.id}` });
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: theme.accent, fontSize: 24 }}>Loading...</Text>
      </View>
    );
  }

  if (!dog) {
    return (
      <ScrollView style={{ backgroundColor: theme.bg, flex: 1 }}>
        <EmptyState icon="x" title="Dog not found" hint="This profile may have been removed or hidden." />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: theme.bg, flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 100 }]}>
      {dog.image_url ? (
        <Image source={{ uri: dog.image_url }} style={styles.dogImage} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.dogImage, { justifyContent: "center", alignItems: "center" }]}>
          <Icon name="dog" size={48} color={theme.muted} />
        </View>
      )}

      {media.filter((m) => m.kind === "photo").length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
          {media.filter((m) => m.kind === "photo").map((m) => (
            <Image key={m.id} source={{ uri: m.url }} style={{ width: 120, height: 90, borderRadius: 10 }} contentFit="cover" transition={120} />
          ))}
        </ScrollView>
      ) : null}

      <Card style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          <View>
            <Title style={{ fontSize: 22 }}>{dog.name}</Title>
            <Subtitle>{dog.breed_text ?? "Unknown breed"}</Subtitle>
          </View>
          <Badge label={dog.public ? "Public" : "Private"} variant={dog.public ? "gold" : "default"} />
        </View>
        <Row style={{ marginTop: 8 }}>
          {dog.sex === "female" && <Badge label="♀ Female" variant="danger" />}
          {dog.sex === "male" && <Badge label="♂ Male" variant="accent" />}
          <Subtitle style={{ marginLeft: 8 }}>{dog.age_text ?? "Unknown age"}</Subtitle>
        </Row>
      </Card>

      {dog.description && (
        <Card style={{ marginBottom: 16 }}>
          <Title style={{ marginBottom: 8 }}>About</Title>
          <Text style={{ color: theme.text }}>{dog.description}</Text>
        </Card>
      )}

      {profile2 && (
        <Card style={{ marginBottom: 16 }}>
          <Title style={{ marginBottom: 8 }}>Breeding Profile</Title>
          <Row>
            <Text style={{ color: theme.muted }}>Availability</Text>
            <Text style={{ color: theme.text, fontWeight: "600" }}>{profile2.availability.replace("_", " ")}</Text>
          </Row>
          {profile2.breeding_fee_cents && profile2.breeding_fee_cents > 0 && (
            <Row>
              <Text style={{ color: theme.muted }}>Breeding Fee</Text>
              <Text style={{ color: theme.text, fontWeight: "600" }}>{formatMoney(profile2.breeding_fee_cents)}</Text>
            </Row>
          )}
          <Row>
            <Text style={{ color: theme.muted }}>Is Stud</Text>
            <Text style={{ color: theme.text, fontWeight: "600" }}>{profile2.is_stud ? "Yes" : "No"}</Text>
          </Row>
          <Row>
            <Text style={{ color: theme.muted }}>Breeding Female</Text>
            <Text style={{ color: theme.text, fontWeight: "600" }}>{profile2.is_female_available ? "Yes" : "No"}</Text>
          </Row>
          {profile2.health_testing && (
            <Row>
              <Text style={{ color: theme.muted }}>Health Testing</Text>
              <Text style={{ color: theme.text }}>{JSON.stringify(profile2.health_testing)}</Text>
            </Row>
          )}
        </Card>
      )}

      {dog.registration_number && (
        <Card style={{ marginBottom: 16 }}>
          <Row>
            <Text style={{ color: theme.muted }}>Registration</Text>
            <Text style={{ color: theme.text, fontWeight: "600" }}>{dog.registration_number}</Text>
          </Row>
        </Card>
      )}

      <Card style={{ marginBottom: 16 }}>
        <Title style={{ marginBottom: 8 }}>Attributes</Title>
        <Row>
          <Text style={{ color: theme.muted }}>Size</Text>
          <Text style={{ color: theme.text }}>{dog.size ?? "—"}</Text>
        </Row>
        <Row>
          <Text style={{ color: theme.muted }}>Coat</Text>
          <Text style={{ color: theme.text }}>{dog.coat ?? "—"}</Text>
        </Row>
        <Row>
          <Text style={{ color: theme.muted }}>Color</Text>
          <Text style={{ color: theme.text }}>{dog.color ?? "—"}</Text>
        </Row>
        <Row>
          <Text style={{ color: theme.muted }}>Health Verified</Text>
          <Text style={{ color: theme.text }}>{dog.health_verified ? "Yes" : "No"}</Text>
        </Row>
        <Row>
          <Text style={{ color: theme.muted }}>Microchipped</Text>
          <Text style={{ color: theme.text }}>{dog.microchipped ? "Yes" : "No"}</Text>
        </Row>
      </Card>

      <View style={styles.actions}>
        {user?.id !== dog.owner_id && (
          <Button
            label="Send Inquiry"
            variant="primary"
            onPress={() =>
              router.push(
                `/inquire?breederId=${dog.owner_id}&dogId=${dog.id}&subject=${encodeURIComponent(dog.name)}` as never,
              )
            }
          />
        )}
        <Button label="Message Owner" onPress={handleMessage} variant="ghost" />
        {hasBreeder && <Button label="Breeding Inquiry" variant="ghost" onPress={handleInquiry} />}
        <Button label="Share" variant="ghost" onPress={handleShare} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 12 },
  dogImage: { width: "100%", height: 240, borderRadius: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#1E2D4A", alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16 },
});