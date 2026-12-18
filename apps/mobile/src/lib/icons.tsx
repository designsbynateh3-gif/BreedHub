import { Lucide } from "@react-native-vector-icons/lucide/static";

/**
 * The Lucide icon names used across the mobile app (font pack:
 * @react-native-vector-icons/lucide). Replaces the old emoji glyphs, which
 * rendered inconsistently (monochrome or missing) in the Android tab bar.
 */
export type IconName =
  | "home"
  | "compass"
  | "shopping-bag"
  | "message-circle"
  | "bookmark"
  | "dna"
  | "bell"
  | "trophy"
  | "crown"
  | "shield-check"
  | "heart-handshake"
  | "user"
  | "users"
  | "dog"
  | "paw-print"
  | "settings"
  | "gift"
  | "megaphone"
  | "heart"
  | "user-plus"
  | "send"
  | "handshake"
  | "party-popper"
  | "gem"
  | "star"
  | "flag"
  | "inbox"
  | "banknote"
  | "wallet"
  | "receipt-text"
  | "clipboard-list"
  | "bar-chart"
  | "pencil"
  | "camera"
  | "image"
  | "arrow-left"
  | "x";

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  return <Lucide name={name} size={size} color={color} />;
}