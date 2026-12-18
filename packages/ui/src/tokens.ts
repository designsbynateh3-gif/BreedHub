export const T = {
  void: "#050810",
  panel: "#0D1220",
  surface: "#131929",
  border: "#1E2D4A",
  cyan: "#00D4FF",
  cyanDim: "#0099BB",
  gold: "#F5C842",
  goldDim: "#B89A20",
  violet: "#8B5CF6",
  violetDim: "#6D44D1",
  rose: "#FF4D8B",
  green: "#00E5A0",
  red: "#FF4D6A",
  text: "#E8F0FF",
  muted: "#6B7A9E",
  white: "#FFFFFF",
} as const;

export const FONT_DISPLAY = "'Space Grotesk', sans-serif";
export const FONT_BODY = "'Inter', sans-serif";

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const SHADOW = {
  glowCyan: "0 0 20px rgba(0,212,255,0.3)",
  glowGold: "0 0 20px rgba(245,200,66,0.3)",
  glowViolet: "0 0 20px rgba(139,92,246,0.3)",
  card: "0 4px 24px rgba(0,0,0,0.35)",
} as const;

export const SPACE = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 40,
} as const;

export const BREAKPOINTS = {
  mobile: 640,
  tablet: 900,
  desktop: 1200,
} as const;