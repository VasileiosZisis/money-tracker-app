import { useState } from "react";
import { View, type GestureResponderEvent } from "react-native";

import { Action, Copy, percentWidth, usePicker } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";

type Point = { label: string; values: readonly number[]; detail: string; incomplete?: boolean };
const height = 145;

export function InspectChart({ points, names, onInspect, onDrill, vertical, reference }: {
  points: readonly Point[]; names: readonly string[]; onInspect?: (index: number) => void; onDrill?: (index: number) => void;
  vertical?: boolean; reference?: number;
}) {
  const { palette } = useAppearance();
  const picker = usePicker();
  const [picked, setPicked] = useState<number>();
  const [width, setWidth] = useState(0);
  const index = Math.min(picked ?? points.length - 1, points.length - 1);
  const selected = points[index];
  if (!selected) return null;
  const values = points.flatMap((point) => point.values);
  const minimum = Math.min(0, ...values);
  const maximum = Math.max(1, ...values, reference ?? 0);
  const scale = (y: number) => height - 12 - (y - minimum) / (maximum - minimum) * (height - 24);
  const plotWidth = Math.max(0, width - 18);
  const dx = (i: number) => 9 + (points.length === 1 ? plotWidth / 2 : i / (points.length - 1) * plotWidth);
  function choose(i: number) { setPicked(i); onInspect?.(i); }
  function touch(event: GestureResponderEvent) {
    if (!plotWidth) return;
    choose(Math.min(points.length - 1, Math.max(0, Math.round((event.nativeEvent.locationX - 9) / plotWidth * (points.length - 1)))));
  }

  return <>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {names.map((name, i) => <View key={name} style={{ gap: 5, flexDirection: "row", alignItems: "center" }}>
        <View style={{ height: 3, width: 15, backgroundColor: palette.charts[i] }} />
        <Copy variant="small" tone="mutedForeground">{name}</Copy>
      </View>)}
    </View>
    <View accessible={false} importantForAccessibility="no-hide-descendants" onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true} onResponderGrant={touch} onResponderMove={touch}
      style={{ height, borderBottomWidth: 1, borderColor: palette.border, position: "relative" }}>
      {width > 0 && <View pointerEvents="none" style={{ flex: 1 }}>
        <View style={{ position: "absolute", top: scale(0), left: 0, right: 0, height: 1, backgroundColor: palette.border }} />
        {reference !== undefined && <View style={{ position: "absolute", top: scale(reference), left: 0, right: 0,
          borderTopWidth: 1, borderStyle: "dashed", borderColor: palette.mutedForeground }} />}
        {points.map((point, i) => point.values.map((value, series) => {
          const color = palette.charts[series % palette.charts.length];
          const x = dx(i);
          const y = scale(value);
          const next = points[i + 1];
          const nx = dx(i + 1);
          const ny = next ? scale(next.values[series]) : y;
          const thickness = 2;
          const length = Math.hypot(nx - x, ny - y);
          const angle = Math.atan2(ny - y, nx - x);
          const barWidth = Math.min(18, plotWidth / points.length * 0.62);
          return <View key={point.label + series}>
            {vertical ? <View style={{ position: "absolute", left: x - barWidth / 2, top: y,
              width: barWidth, height: Math.max(2, scale(0) - y), borderTopLeftRadius: 3, borderTopRightRadius: 3,
              borderWidth: point.incomplete ? 1 : 0, borderColor: color,
              backgroundColor: point.incomplete ? palette.surface : color, opacity: index === i ? 1 : 0.68 }} /> : <>
              {next && <View style={{ position: "absolute", top: (y + ny) / 2 - thickness / 2, left: (x + nx - length) / 2, width: length,
                height: thickness, transform: [{ rotate: `${angle}rad` }], backgroundColor: next.incomplete ? "transparent" : color,
                borderStyle: next.incomplete ? "dashed" : "solid", borderTopWidth: next.incomplete ? 2 : 0, borderColor: color }} />}
              <View style={{ position: "absolute", top: y - 4, left: x - 4, width: 8, height: 8, borderRadius: 4, borderWidth: 2,
                backgroundColor: point.incomplete ? palette.surface : color, borderColor: index === i ? palette.foreground : color }} />
            </>}
          </View>;
        }))}
      </View>}
    </View>
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
      <Copy variant="small" tone="mutedForeground" style={{ flexShrink: 1 }}>{points[0].label}</Copy>
      {points.length > 1 && <Copy variant="small" tone="mutedForeground" style={{ flexShrink: 1, textAlign: "right" }}>{points[points.length - 1].label}</Copy>}
    </View>
    <Copy accessibilityLiveRegion="polite">{selected.label}{selected.incomplete ? " · Incomplete month" : ""}{"\n"}{selected.detail}</Copy>
    <Action label="Inspect chart values" onPress={() => picker.open({ title: "Chart values", ordered: true,
      options: points.map((point, i) => ({ id: String(i), label: point.label, detail: point.detail })),
      selected: String(index), choose: (value) => choose(Number(value)) })} />
    {onDrill && <Action label="View transactions for this period" onPress={() => onDrill(index)} />}
    {picker.sheet}
  </>;
}

export function RangeGraphic({ middleStart, middleEnd, median }: { middleStart: number; middleEnd: number; median: number }) {
  const { palette } = useAppearance();
  return <View importantForAccessibility="no-hide-descendants" style={{ height: 24, justifyContent: "center" }}>
    <View style={{ height: 2, backgroundColor: palette.mutedForeground }} />
    <View style={{ position: "absolute", left: percentWidth(middleStart), width: percentWidth(middleEnd - middleStart),
      height: 12, borderRadius: 4, backgroundColor: palette.accent }} />
    <View style={{ position: "absolute", left: percentWidth(median), height: 22, width: 3, backgroundColor: palette.primary }} />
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
