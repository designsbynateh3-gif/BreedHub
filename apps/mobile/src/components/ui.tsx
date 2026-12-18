import * as React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextStyle, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@/lib/theme";
import { Icon, type IconName } from "@/lib/icons";

/** Text or view style — screens freely mix layout + typography props. */
export type AnyStyle = ViewStyle | TextStyle;

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: AnyStyle; onPress?: () => void }) {
  const theme = useTheme();
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style], pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>{children}</View>;
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Title({ children, style }: { children: React.ReactNode; style?: AnyStyle }) {
  const theme = useTheme();
  return <Text style={[styles.title, { color: theme.text }, style]}>{children}</Text>;
}

export function Subtitle({ children, style }: { children: React.ReactNode; style?: AnyStyle }) {
  const theme = useTheme();
  return <Text style={[styles.subtitle, { color: theme.muted }, style]}>{children}</Text>;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  loading,
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "ghost" | "danger" | "gold";
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
}) {
  const theme = useTheme();
  const bg = variant === "primary" ? theme.accent : variant === "danger" ? theme.danger : variant === "gold" ? theme.gold : "transparent";
  const color = variant === "ghost" ? theme.accent : variant === "gold" ? theme.bg : "#FFFFFF";
  const border = variant === "ghost" ? theme.border : bg;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: border, opacity: disabled || loading ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {icon ? <Icon name={icon} size={16} color={color} /> : null}
          <Text style={[styles.buttonText, { color }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  secure,
  autoCapitalize,
  placeholder,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  secure?: boolean;
  autoCapitalize?: "none" | "words";
  placeholder?: string;
  keyboardType?: "default" | "decimal-pad" | "number-pad";
}) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: theme.muted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secure}
        autoCapitalize={autoCapitalize ?? "none"}
        autoCorrect={false}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        keyboardType={keyboardType}
        style={[styles.input, { backgroundColor: theme.input, borderColor: theme.border, color: theme.text }]}
      />
    </View>
  );
}

/**
 * Avatar with a deterministic initial fallback — the same treatment the website
 * uses, so a member looks like themselves in every client.
 */
export function Avatar({
  name,
  url,
  size = 40,
}: {
  name?: string | null;
  url?: string | null;
  size?: number;
}) {
  const theme = useTheme();
  const label = (name ?? "?").trim();
  const initial = (label[0] ?? "?").toUpperCase();
  if (url) {
    return (
      <Image
        source={{ uri: url }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.surface }}
        contentFit="cover"
        transition={120}
        accessibilityLabel={label || "Member"}
      />
    );
  }
  return (
    <View
      style={[
        styles.avatarFallback,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <Text style={{ color: theme.text, fontWeight: "700", fontSize: Math.round(size * 0.4) }}>
        {initial}
      </Text>
    </View>
  );
}

/**
 * Small numeric badge used for unread message / inquiry counts.
 */
export function CountBadge({ count }: { count: number }) {
  const theme = useTheme();
  if (count <= 0) return null;
  return (
    <View style={[styles.countBadge, { backgroundColor: theme.accent }]}>
      <Text style={[styles.countBadgeText, { color: theme.bg }]}>
        {count > 99 ? "99+" : String(count)}
      </Text>
    </View>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.accent + "22", borderColor: theme.accent }]}>
      <Text style={[styles.badgeText, { color: theme.accent }]}>{role.toUpperCase()}</Text>
    </View>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  const theme = useTheme();
  if (!children) return null;
  return <Text style={[styles.error, { color: theme.danger }]}>{children}</Text>;
}

export function Chip({
  label,
  active = false,
  onPress,
  variant = "default",
  icon,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  variant?: "default" | "accent" | "danger";
  icon?: IconName;
}) {
  const theme = useTheme();
  const bg = active ? theme.accent : theme.surface;
  const color = active ? theme.bg : theme.muted;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: bg, borderColor: active ? theme.accent : theme.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {icon ? <Icon name={icon} size={13} color={color} /> : null}
        <Text style={[styles.chipText, { color }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

export function Badge({ label, variant = "default" }: { label: string; variant?: "default" | "accent" | "danger" | "gold" | "violet" | "green" }) {
  const theme = useTheme();
  const colors: Record<string, { bg: string; text: string }> = {
    default: { bg: theme.surface, text: theme.muted },
    accent: { bg: theme.accent + "1f", text: theme.accent },
    danger: { bg: theme.danger + "1f", text: theme.danger },
    gold: { bg: theme.gold + "1f", text: theme.gold },
    violet: { bg: theme.violet + "1f", text: theme.violet },
    green: { bg: theme.green + "1f", text: theme.green },
  };
  const color = colors[variant] ?? colors.default;
  return (
    <View style={[styles.badge, { backgroundColor: color.bg, borderColor: color.text }]}>
      <Text style={[styles.badgeText, { color: color.text }]}>{label}</Text>
    </View>
  );
}

export function StatCard({ label, value, icon, accent, sub }: { label: string; value: string | number; icon?: IconName; accent?: string; sub?: string }) {
  const theme = useTheme();
  return (
    <Card style={{ flex: 1 }}>
      {icon ? (
        <View style={{ marginBottom: 6 }}>
          <Icon name={icon} size={22} color={accent ?? theme.text} />
        </View>
      ) : null}
      <Text style={[styles.statValue, { color: accent ?? theme.text, fontWeight: "800" }]}>{value}</Text>
      <Subtitle>{label}</Subtitle>
      {sub && <Text style={[styles.statSub, { color: theme.muted }]}>{sub}</Text>}
    </Card>
  );
}

export function SectionHeader({ title, subtitle, actionLabel, onAction }: { title: string; subtitle?: string; actionLabel?: string; onAction?: () => void }) {
  const theme = useTheme();
  if (!title && !subtitle && !actionLabel) return null;
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.flex}>
        <Title>{title}</Title>
        {subtitle ? <Subtitle>{subtitle}</Subtitle> : null}
      </View>
      {actionLabel && (
        <Pressable onPress={onAction} style={{ padding: 8 }}>
          <Text style={{ color: theme.accent, fontWeight: "700" }}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function EmptyState({ title, hint, icon = "paw-print" }: { title: string; hint?: string; icon?: IconName }) {
  const theme = useTheme();
  return (
    <Card style={{ alignItems: "center", justifyContent: "center", paddingVertical: 28 }}>
      <View style={{ marginBottom: 8 }}>
        <Icon name={icon} size={28} color={theme.muted} />
      </View>
      <Text style={{ color: theme.text, fontWeight: "700", textAlign: "center" as const }}>{title}</Text>
      {hint ? <Subtitle style={{ textAlign: "center", marginTop: 4 }}>{hint}</Subtitle> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 16, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 24, fontWeight: "700" },
  subtitle: { fontSize: 13, marginTop: 2 },
  button: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 16, borderWidth: 1, alignItems: "center" },
  buttonText: { fontSize: 15, fontWeight: "600" },
  field: { gap: 6, marginBottom: 12 },
  fieldLabel: { fontSize: 13, fontWeight: "500" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start" },
  badgeText: { fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  error: { fontSize: 13, marginVertical: 6 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 6,
  },
  chipText: { fontSize: 12, fontWeight: "600" },
  statValue: { fontSize: 22, fontWeight: "800" },
  statSub: { fontSize: 12, marginTop: 4 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  avatarFallback: { alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth },
  countBadge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  countBadgeText: { fontSize: 11, fontWeight: "800" },
  flex: { flex: 1 },
});
