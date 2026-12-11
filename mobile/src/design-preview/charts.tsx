import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture, useTapGesture, useExclusiveGestures } from "react-native-gesture-handler";
import Svg, { Circle, Line, Rect, Text } from "react-native-svg";

import { Action, Amount, Card, Copy, MoneyRow, percentWidth, usePicker } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";
import { chartAxis, chartIndexAt, chartLabelIndices } from "./chart-geometry";

type Point = {
  label: string;
  tickLabel?: string;
  values: readonly (number | null)[];
  detail: string;
  exact?: readonly { label: string; value: string }[];
  incomplete?: boolean;
};

const axisMoney = new Intl.NumberFormat(undefined, {
  style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const monthAxis = new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit", timeZone: "UTC" });
export const chartMonth = (month: string) => monthAxis.format(new Date(month + "-01T00:00:00Z"));

export function InspectChart({ points, names, selectedIndex, onInspect, onDrill, vertical, reference, semanticMoney, showLegend = true }: {
  points: readonly Point[]; names: readonly string[]; onInspect?: (index: number) => void; onDrill?: (index: number) => void;
  vertical?: boolean; reference?: number; selectedIndex?: number; showLegend?: boolean; semanticMoney?: boolean;
}) {
  const { palette } = useAppearance();
  const picker = usePicker();
  const seriesColors = semanticMoney ? [palette.success, palette.destructive] : palette.charts;
  const { fontScale, width: screen } = useWindowDimensions();
  const [picked, setPicked] = useState<number>();
  const [measured, setMeasured] = useState(0);
  const index = Math.min(selectedIndex ?? picked ?? points.length - 1, points.length - 1);
  const selected = points[index];
  const values = points.flatMap((point) => point.values.filter((value): value is number => value !== null));
  if (reference !== undefined) values.push(reference);
  const axis = chartAxis(values, vertical);
  const labelSize = 10 * Math.min(fontScale, 1.5);
  const width = measured || Math.max(160, screen - 64);
  const left = Math.max(...axis.ticks.map((tick) => axisLabel(tick).length)) * labelSize * 0.67 + 8;
  const right = Math.max(left + 25, width - 18);
  const plotWidth = right - left;
  const top = 10;
  const bottom = names.length === 1 && !vertical ? 102 : 132;
  const scale = (y: number) => bottom - (y - axis.low) / (axis.high - axis.low) * (bottom - top);
  const dx = (i: number) => points.length === 1 ? (left + right) / 2 : left + i / (points.length - 1) * plotWidth;
  function choose(i: number) {
    if (i === index) return;
    setPicked(i);
    onInspect?.(i);
  }
  const selectAt = (x: number) => choose(chartIndexAt(x, left, right, points.length));
  const pan = usePanGesture({ runOnJS: true, activeOffsetX: [-8, 8], failOffsetY: [-8, 8],
    onActivate: (event) => selectAt(event.x), onUpdate: (event) => selectAt(event.x) });
  const tap = useTapGesture({ runOnJS: true, maxDistance: 8, onActivate: (event) => selectAt(event.x) });
  const gesture = useExclusiveGestures(pan, tap);
  if (!selected) return <Copy tone="mutedForeground">No chart values available.</Copy>;
  const partial = points.some((point) => point.incomplete);
  const activeX = dx(index);
  const barWidth = Math.min(20, plotWidth / points.length * 0.55);
  const labelIndexes = chartLabelIndices(points.length, plotWidth, 57 * Math.min(fontScale, 1.5));
  const inspect = () => picker.open({ title: "Chart values", ordered: true,
    options: points.map((point, i) => ({ id: String(i), label: point.label + (point.incomplete ? " · Incomplete" : ""), detail: point.detail })),
    selected: String(index), choose: (value) => choose(Number(value)) });

  return <>
    {showLegend && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {names.map((name, i) => <View key={name} style={{ gap: 5, flexDirection: "row", alignItems: "center" }}>
        <View style={{ height: 3, width: 14, backgroundColor: seriesColors[i] }} />
        <Copy variant="small" tone="mutedForeground">{name}</Copy>
      </View>)}
      {partial && <Copy variant="small" tone="mutedForeground">◌ Incomplete month · actuals to date</Copy>}
      {reference !== undefined && <Copy variant="small" tone="mutedForeground">┄ Typical</Copy>}
    </View>}
    <GestureDetector gesture={gesture}>
      <View collapsable={false} importantForAccessibility="no-hide-descendants"
        onLayout={({ nativeEvent }) => setMeasured(nativeEvent.layout.width)}>
        <Svg width={width} height={bottom + labelSize + 14} pointerEvents="none">
          {axis.ticks.map((tick) => <Line key={tick} x1={left} x2={width - 1} y1={scale(tick)} y2={scale(tick)}
            stroke={tick === 0 ? palette.mutedForeground : palette.border} strokeWidth={tick === 0 ? 1.4 : 0.7} />)}
          {axis.ticks.map((tick) => <Text key={tick} x={left - 5} y={scale(tick) + labelSize * 0.33}
            textAnchor="end" fill={palette.mutedForeground} fontSize={labelSize}>{axisLabel(tick)}</Text>)}
          {reference !== undefined && <Line x1={left} x2={width} y1={scale(reference)} y2={scale(reference)}
            stroke={palette.mutedForeground} strokeWidth={1.2} strokeDasharray="4 4" />}
          <Line x1={activeX} x2={activeX} y1={top} y2={bottom} stroke={palette.foreground} opacity={0.45} strokeDasharray="2 3" />
          {points.map((point, i) => point.values.map((value, series) => {
            if (value === null || !Number.isFinite(value)) return null;
            const key = i + "-" + series;
            const color = seriesColors[series % seriesColors.length];
            const x = dx(i);
            const y = scale(value);
            if (vertical) {
              const zero = scale(0);
              return <Rect key={key} x={x - barWidth / 2} y={Math.min(y, zero) - (value === 0 ? 1 : 0)}
                width={barWidth} height={Math.max(1, Math.abs(zero - y))} rx={2} fill={point.incomplete ? palette.surface : color}
                stroke={color} strokeWidth={point.incomplete ? 1.5 : 0} strokeDasharray={point.incomplete ? "3 2" : undefined}
                opacity={i === index ? 1 : 0.68} />;
            }
            const next = points[i + 1]?.values[series];
            return <Line key={key} x1={x} y1={y} x2={next != null && Number.isFinite(next) ? dx(i + 1) : x}
              y2={next != null && Number.isFinite(next) ? scale(next) : y} stroke={color} strokeWidth={2}
              strokeDasharray={point.incomplete || points[i + 1]?.incomplete ? "5 4" : undefined} />;
          }))}
          {!vertical && points.map((point, i) => point.values.map((value, series) => {
            const isolated = points[i - 1]?.values[series] == null && points[i + 1]?.values[series] == null;
            if (value === null || !Number.isFinite(value) || (points.length > 8 && i !== index && !point.incomplete && !isolated)) return null;
            const color = seriesColors[series % seriesColors.length];
            return <Circle key={i + "-" + series} cx={dx(i)} cy={scale(value)} r={i === index ? 4.5 : 3}
              fill={point.incomplete ? palette.surface : color} stroke={i === index ? palette.foreground : color} strokeWidth={1.4} />;
          }))}
          {labelIndexes.map((i, order) => <Text key={i} x={order === labelIndexes.length - 1 && order !== 0 ? width - 2 : dx(i)}
            y={bottom + labelSize + 5} textAnchor={order === 0 && labelIndexes.length > 1 ? "start" :
              order === labelIndexes.length - 1 && order !== 0 ? "end" : "middle"}
            fill={palette.mutedForeground} fontSize={labelSize}>{points[i].tickLabel ?? points[i].label}</Text>)}
        </Svg>
      </View>
    </GestureDetector>
    {!selected.exact && names.length === 1 && !onDrill ? <MoneyRow
      title={selected.label} accessibilityHint="Inspect chart values" amount={selected.detail} onPress={inspect} /> : <Card inset>
      <Action kind="selector" label={selected.label + (selected.incomplete ? " · Incomplete" : "")}
        accessibilityLabel={`Inspect chart values, ${selected.label}`} onPress={inspect} />
      <View accessibilityLiveRegion="polite">
        {selected.exact ? selected.exact.map(({ label, value }) => <MoneyRow key={label} title={label} amount={value} />) :
          names.length === 1 ? <Amount value={selected.detail} /> : <Copy>{selected.detail}</Copy>}
      </View>
      {onDrill && <Action kind="text" label="View transactions for this period" onPress={() => onDrill(index)} />}
    </Card>}
    {picker.sheet}
  </>;
}

function axisLabel(value: number) {
  const absolute = Math.abs(value);
  if (absolute < 1000) return axisMoney.format(value);
  const [unit, divisor] = absolute >= 1e9 ? ["B", 1e9] as const
    : absolute >= 1e6 ? ["M", 1e6] as const : ["k", 1000] as const;
  return (value < 0 ? "−" : "") + "$" + Number((absolute / divisor).toPrecision(4)) + unit;
}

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
