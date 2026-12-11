// These roles mirror the CashContour web palette in app/globals.css.
export const colors = {
  light: {
    background: "#edf2f7",
    foreground: "#0b1220",
    mutedForeground: "#526176",
    primary: "#0f5264",
    primaryForeground: "#f7fcfd",
    card: "rgba(255, 255, 255, 0.96)",
    border: "rgba(71, 85, 105, 0.34)",
    success: "#0e6b50",
    destructive: "#a61b12",
    accent: "#cfe6e3",
    surface: "#ffffff",
    muted: "#e4e9ef",
    warning: "#92570a",
    info: "#0f5264",
    charts: ["#0f5264", "#b55432", "#5274a5", "#7a6aa6", "#6b7c55"],
    scrim: "rgba(11, 18, 32, 0.48)",
    shadow: "0 2px 6px rgba(15, 23, 42, 0.25)",
  },
  dark: {
    background: "#060c14",
    foreground: "#eef4fa",
    mutedForeground: "#aebacc",
    primary: "#8fd8cf",
    primaryForeground: "#04110f",
    card: "rgba(16, 29, 46, 0.96)",
    border: "rgba(148, 163, 184, 0.3)",
    success: "#7ddbb5",
    destructive: "#ff8c8c",
    accent: "rgba(143, 216, 207, 0.24)",
    surface: "#111d2d",
    muted: "rgba(148, 163, 184, 0.12)",
    warning: "#ffd28b",
    info: "#8fd8cf",
    charts: ["#8fd8cf", "#f39a72", "#8fb5e7", "#b7a2e1", "#adc68e"],
    scrim: "rgba(0, 0, 0, 0.66)",
    shadow: "0 2px 6px rgba(0, 0, 0, 0.45)",
  },
} as const;

export type Palette = typeof colors.light | typeof colors.dark;
export const tokens = {
  space: { gutter: 16, related: 12, section: 24 },
  radius: { card: 16, inset: 12, control: 10 },
  type: { small: 12, body: 14, label: 14, heading: 17, title: 21, money: 16, summary: 29, hero: 36 },
} as const;
