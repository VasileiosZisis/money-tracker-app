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
  },
} as const;
