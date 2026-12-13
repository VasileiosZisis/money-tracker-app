import Svg, { Path } from "react-native-svg";

const shapes = {
  menu: "M4 6h16M4 12h16M4 18h16",
  add: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  back: "M14.5 5.5 8 12l6.5 6.5",
  chevron: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  up: "m6 15 6-6 6 6",
  select: "m8 9 4-4 4 4m-8 6 4 4 4-4",
  check: "m5 12 4 4L19 6",
  dashboard: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  insights: "M3 19.5h18M6 16v-4h3v4M10.5 16V5h3v11M15 16V9h3v7",
  transactions: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h4",
  folder: "M3 7h7l2 2h9v10H3zM3 7V5h6l2 2",
  archive: "M4 8h16v12H4zM3 4h18v4H3zM9 12h6",
  planned: "M4 6h16v14H4zM8 4v4M16 4v4M4 10h16M8 14h3M13 14h3",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4M15 10v4M10 16v4",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2",
  income: "M6 6h12v12M18 6 6 18",
  expense: "M6 18h12V6M18 18 6 6",
  attention: "M12 3 2 20h20L12 3ZM12 9v5M12 16.5v.5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  moon: "M20.5 15A8.8 8.8 0 0 1 9 3.5 9 9 0 1 0 20.5 15Z",
  system: "M3 5h18v12H3zM9 21h6M12 17v4",
} as const;
export type IconName = keyof typeof shapes;

export function NativeIcon({ name, color, size = 21 }: { name: IconName; color: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
    <Path d={shapes[name]} fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
