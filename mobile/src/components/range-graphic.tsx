import { View } from "react-native";
import { percentWidth } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";

export function RangeGraphic({ middleStart, middleEnd, median, collapsed }: {
  middleStart: number; middleEnd: number; median: number; collapsed?: boolean;
}) {
  const { palette } = useAppearance();
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ height: 24, marginHorizontal: 2, justifyContent: "center" }}>
    {!collapsed && <View style={{ height: 2, backgroundColor: palette.mutedForeground }} />}
    <View style={{ position: "absolute", left: percentWidth(middleStart), width: percentWidth(middleEnd - middleStart),
      minWidth: 3, borderRadius: 4, height: 12, backgroundColor: palette.accent }} />
    <View style={{ position: "absolute", left: percentWidth(median), marginLeft: -1.5, width: 3, height: 22, backgroundColor: palette.primary }} />
  </View>;
}
