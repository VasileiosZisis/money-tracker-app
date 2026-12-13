import { View } from "react-native";
import { percentWidth } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";

export { chartMonth, InspectChart } from "@/components/financial-chart";

export function RangeGraphic({ middleStart, middleEnd, median, collapsed }: {
  middleStart: number; middleEnd: number; median: number; collapsed?: boolean;
}) {
  const { palette } = useAppearance();
  return <View importantForAccessibility="no-hide-descendants" style={{ height: 24, marginHorizontal: 2, justifyContent: "center" }}>
    {!collapsed && <View style={{ height: 2, backgroundColor: palette.mutedForeground }} />}
    <View style={{ position: "absolute", left: percentWidth(middleStart), width: percentWidth(middleEnd - middleStart),
      minWidth: 3, height: 12, borderRadius: 4, backgroundColor: palette.accent }} />
    <View style={{ position: "absolute", left: percentWidth(median), marginLeft: -1.5, height: 22, width: 3, backgroundColor: palette.primary }} />
  </View>;
}

export function DivergingBar({ position, increase }: { position: number; increase: boolean }) {
  const { palette } = useAppearance();
  return <View importantForAccessibility="no-hide-descendants" style={{ height: 12, borderRadius: 4, backgroundColor: palette.muted }}>
    <View style={{ position: "absolute", left: "50%", width: 1, height: 12, backgroundColor: palette.foreground }} />
    <View style={{ position: "absolute", left: percentWidth(increase ? 50 : 50 - position / 2),
      width: percentWidth(position / 2), height: 12, borderRadius: 3, backgroundColor: palette.charts[increase ? 1 : 2] }} />
  </View>;
}
