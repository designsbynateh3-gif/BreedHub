import { useColorScheme } from "react-native";

export type Theme = {
  bg: string;
  card: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  green: string;
  gold: string;
  violet: string;
  danger: string;
  input: string;
};

export const palette = {
  dark: {
    bg: "#050810",
    card: "#0D1220",
    surface: "#131929",
    border: "#1E2D4A",
    text: "#E8F0FF",
    muted: "#6B7A9E",
    accent: "#00D4FF",
    green: "#00E5A0",
    gold: "#F5C842",
    violet: "#8B5CF6",
    danger: "#FF4D6A",
    input: "#131929",
  },
  light: {
    bg: "#F4F7FC",
    card: "#FFFFFF",
    surface: "#F0F4FA",
    border: "#D6E0F0",
    text: "#0A1020",
    muted: "#5B6B8A",
    accent: "#0088CC",
    green: "#00A870",
    gold: "#C9961A",
    violet: "#6D44D1",
    danger: "#D92D20",
    input: "#FFFFFF",
  },
} as const;

export function useTheme(): Theme {
  const scheme = useColorScheme();
  return palette[scheme === "dark" ? "dark" : "light"];
}