import { useEffect, useMemo, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture, useTapGesture, useExclusiveGestures } from "react-native-gesture-handler";
import Svg, { G, Circle, Line, Path, Rect, Text } from "react-native-svg";

import { Action, Amount, Card, Copy, MoneyRow, Picker } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";
import { cashFlowMarkerOrder, cashFlowMarkerStyle, chartAxis, chartIndexAt, chartLabelIndices, chartPointBounds, showLineMarker } from "./chart-geometry";

export type FinancialChartPoint = {
  label: string;
  tickLabel?: string;
  values: readonly (number | null)[];
  detail: string;
  exact?: readonly { label: string; value: string; tone?: "success" | "destructive" | "foreground" }[];
  incomplete?: boolean;
};

const monthAxis = new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit", timeZone: "UTC" });
export const chartMonth = (month: string) => monthAxis.format(new Date(month + "-01T00:00:00Z"));

export function InspectChart({ points, names, selectedIndex, initialIndex, onInspect, onDrill, drillLabel = "View transactions for this period",
  vertical, reference, semanticMoney, distinguishSeries, showLegend = true, currency = "USD" }: {
  points: readonly FinancialChartPoint[]; names: readonly string[]; onInspect?: (index: number) => void; onDrill?: (index: number) => void;
  drillLabel?: string; distinguishSeries?: boolean;
  vertical?: boolean; reference?: number; selectedIndex?: number; initialIndex?: number; showLegend?: boolean; semanticMoney?: boolean; currency?: string;
}) {
  const { palette } = useAppearance();
  const [valuesOpen, setValuesOpen] = useState(false);
  const seriesColors = useMemo(() => semanticMoney ? [palette.success, palette.destructive] : palette.charts, [semanticMoney, palette]);
  const { fontScale, width: screen } = useWindowDimensions();
  const [picked, setPicked] = useState<number>();
  const [measured, setMeasured] = useState(0);
  const index = Math.min(Math.max(0, selectedIndex ?? picked ?? initialIndex ?? points.length - 1), points.length - 1);
  const selected = points[index];
  const handledIndex = useRef(index);
  useEffect(() => { handledIndex.current = index; }, [index]);
  const labelSize = 10 * Math.min(fontScale, 1.5);
  const width = measured || Math.max(130, screen - 64);
  const bottom = names.length === 1 && !vertical ? 102 : 132;
  const geometry = useMemo(() => {
    const values = points.flatMap((point) => point.values.filter((value): value is number => value !== null));
    if (reference !== undefined) values.push(reference);
    const axis = chartAxis(vertical && values.every((value) => value === 0) ? [0, 1] : values, vertical || semanticMoney);
    const step = axis.ticks.length > 1 ? axis.ticks[1] - axis.ticks[0] : axis.high - axis.low;
    const peak = Math.max(Math.abs(axis.low), Math.abs(axis.high));
    const significantDigits = Math.max(4, Math.min(15, Math.ceil(Math.log10(peak / step)) + 2));
    const fractionDigits = Math.max(2, Math.min(6, Math.ceil(-Math.log10(step)) + 1));
    const compact = new Intl.NumberFormat(undefined, { style: "currency", currency, notation: "compact", maximumSignificantDigits: significantDigits });
    const scaled = new Intl.NumberFormat(undefined, { style: "currency", currency, maximumSignificantDigits: significantDigits });
    const ordinary = new Intl.NumberFormat(undefined, { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: fractionDigits });
    const nativeCompact = compact.format(1000).length < ordinary.format(1000).length;
    const labels = axis.ticks.map((tick) => {
      const absolute = Math.abs(tick);
      if (absolute < 1000) return ordinary.format(tick);
      if (nativeCompact) return compact.format(tick);
      const [divisor, suffix] = absolute >= 1e12 ? [1e12, "T"] as const : absolute >= 1e9 ? [1e9, "B"] as const
        : absolute >= 1e6 ? [1e6, "M"] as const : [1000, "k"] as const;
      return scaled.format(tick / divisor) + suffix;
    });
    const left = Math.min(width * 0.43, Math.max(...labels.map((label) => label.length)) * labelSize * 0.64 + 9);
    const right = Math.max(left + 25, width - 18);
    const { pointLeft, pointRight, barWidth } = chartPointBounds(left, right, points.length, !!vertical);
    const top = 10;
    const scale = (y: number) => bottom - (y - axis.low) / (axis.high - axis.low) * (bottom - top);
    const dx = (i: number) => points.length === 1 ? (left + right) / 2 : pointLeft + i / (points.length - 1) * (pointRight - pointLeft);
    const ticks = axis.ticks.map((tick, i) => ({ tick, label: labels[i - 1] === labels[i] ? "" : labels[i], y: scale(tick) }));
    const labelsAt = chartLabelIndices(points.length, pointRight - pointLeft, 57 * Math.min(fontScale, 1.5));
    const series = names.map((_, seriesIndex) => {
      const paths = { complete: "", incomplete: "" };
      const markers: { index: number; x: number; y: number; hollow: boolean }[] = [];
      points.forEach((point, i) => {
        const value = point.values[seriesIndex];
        if (value == null || !Number.isFinite(value)) return;
        const previous = points[i - 1]?.values[seriesIndex];
        const next = points[i + 1]?.values[seriesIndex];
        const x = dx(i);
        const y = scale(value);
        if (next != null && Number.isFinite(next)) {
          const key = point.incomplete || points[i + 1]?.incomplete ? "incomplete" : "complete";
          paths[key] += `M${x.toFixed(2)},${y.toFixed(2)}L${dx(i + 1).toFixed(2)},${scale(next).toFixed(2)}`;
        }
        if (showLineMarker(false, point.incomplete ?? false, previous, next) || (distinguishSeries && labelsAt.includes(i))) {
          markers.push({ index: i, x, y, hollow: !!point.incomplete });
        }
      });
      return { paths, markers };
    });
    return { top, left, pointLeft, pointRight, barWidth, dx, scale, ticks, labelsAt, series };
  }, [bottom, currency, distinguishSeries, fontScale, labelSize, names, points, reference, semanticMoney, vertical, width]);
  const { top, left, pointLeft, pointRight, barWidth, dx, scale, ticks, labelsAt, series } = geometry;
  function choose(i: number) {
    if (i === handledIndex.current) return;
    handledIndex.current = i;
    setPicked(i);
    onInspect?.(i);
  }
  const selectAt = (x: number) => choose(chartIndexAt(x, pointLeft, pointRight, points.length));
  const pan = usePanGesture({ runOnJS: true, activeOffsetX: [-8, 8], failOffsetY: [-8, 8],
    onActivate: (event) => selectAt(event.x), onUpdate: (event) => selectAt(event.x) });
  const tap = useTapGesture({ runOnJS: true, maxDistance: 8, onActivate: (event) => selectAt(event.x) });
  const gesture = useExclusiveGestures(pan, tap);
  if (!selected) return <Copy tone="mutedForeground">No chart values available.</Copy>;
  const partial = points.some((point) => point.incomplete);
  const activeX = dx(index);

  const inspect = () => setValuesOpen(true);

  return <>
    {showLegend && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {names.map((name, i) => <View key={name} style={{ gap: 5, flexDirection: "row", alignItems: "center" }}>
        <View style={{ height: 3, width: 14, backgroundColor: seriesColors[i] }} />
        {distinguishSeries && <Svg width={12} height={12} viewBox="0 0 16 16" accessible={false}>
          <CashFlowMarker x={8} y={8} series={i === 1 ? 1 : 0} color={seriesColors[i]} surface={palette.surface} />
        </Svg>}
        <Copy variant="small" tone="mutedForeground">{name}</Copy>
      </View>)}
      {partial && <Copy variant="small" tone="mutedForeground">◌ Incomplete month · actuals to date</Copy>}
      {reference !== undefined && <Copy variant="small" tone="mutedForeground">┄ Typical</Copy>}
    </View>}
    <GestureDetector gesture={gesture}>
      <View collapsable={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        onLayout={({ nativeEvent }) => setMeasured(nativeEvent.layout.width)}>
        <Svg width={width} height={bottom + labelSize + 14} pointerEvents="none">
          {ticks.filter(({ tick }) => tick !== reference).map(({ tick, label, y }) => <Line key={label + tick} x1={left} x2={width - 1} y1={y} y2={y}
            stroke={tick === 0 ? palette.mutedForeground : palette.border} strokeWidth={tick === 0 ? 1.4 : 0.7} />)}
          {ticks.map(({ tick, label, y }) => <Text key={tick} x={left - 5} y={y + labelSize * 0.33}
            textAnchor="end" fill={palette.mutedForeground} fontSize={labelSize}>{label}</Text>)}
          {reference !== undefined && <Line x1={left} x2={width} y1={scale(reference)} y2={scale(reference)}
            stroke={palette.mutedForeground} strokeWidth={1.2} strokeDasharray="4 4" />}
          <Line x1={activeX} x2={activeX} y1={top} y2={bottom} stroke={palette.foreground} opacity={0.45} strokeDasharray="2 3" />
          {vertical ? points.map((point, i) => point.values.map((value, seriesIndex) => {
            if (value === null || !Number.isFinite(value)) return null;
            const color = seriesColors[seriesIndex % seriesColors.length];
            const zero = scale(0);
            const y = scale(value);
            return <Rect key={i + "-" + seriesIndex} x={dx(i) - barWidth / 2} y={Math.min(y, zero) - (value === 0 ? 1 : 0)}
              width={barWidth} height={Math.max(1, Math.abs(zero - y))} rx={2} fill={point.incomplete ? palette.surface : color}
              stroke={color} strokeWidth={point.incomplete ? 1.5 : 0} strokeDasharray={point.incomplete ? "3 2" : undefined}
              opacity={i === index ? 1 : 0.68} />;
          })) : <>
            {series.map(({ paths, markers }, i) => {
              const color = seriesColors[i % seriesColors.length];
              return <G key={i}>
                {!!paths.complete && <Path d={paths.complete} stroke={color} strokeWidth={2} fill="none" />}
                {!!paths.incomplete && <Path d={paths.incomplete} stroke={color} strokeWidth={2} fill="none" strokeDasharray="5 4" />}
                {!distinguishSeries && markers.filter((point) => point.index !== index).map(({ index: point, x, y, hollow }) =>
                  <Circle key={point} cx={x} cy={y} r={3} fill={hollow ? palette.surface : color} stroke={color} strokeWidth={1.4} />)}
              </G>;
            })}
            {distinguishSeries ? cashFlowMarkerOrder.map((i) => {
              const style = { series: i, color: seriesColors[i], surface: palette.surface };
              const value = selected.values[i];
              return <G key={i}>
                {series[i]?.markers.filter((point) => point.index !== index).map(({ index: month, x, y, hollow }) =>
                  <CashFlowMarker key={month} x={x} y={y} incomplete={hollow} {...style} />)}
                {value != null && Number.isFinite(value) && <CashFlowMarker x={activeX} y={scale(value)}
                  selected incomplete={selected.incomplete} {...style} />}
              </G>;
            }) : selected.values.map((value, i) => {
              if (value === null || !Number.isFinite(value)) return null;
              const color = seriesColors[i % seriesColors.length];
              return <Circle key={i} cx={activeX} cy={scale(value)} r={4.5}
                fill={selected.incomplete ? palette.surface : color} stroke={palette.foreground} strokeWidth={1.4} />;
            })}
          </>}
          {labelsAt.map((i, order) => <Text key={i} x={!vertical && order === labelsAt.length - 1 && order !== 0 ? width - 2 : dx(i)}
            y={bottom + labelSize + 5} textAnchor={order === 0 && labelsAt.length > 1 ? "start" :
              order === labelsAt.length - 1 && order !== 0 ? "end" : "middle"}
            fill={palette.mutedForeground} fontSize={labelSize}>{points[i].tickLabel ?? points[i].label}</Text>)}
        </Svg>
      </View>
    </GestureDetector>
    {!selected.exact && names.length === 1 && !onDrill ? <MoneyRow
      title={selected.label} accessibilityHint="Inspect chart values" amount={selected.detail} onPress={inspect} /> : <Card inset>
      <Action kind="selector" label={selected.label + (selected.incomplete ? " · Incomplete" : "")}
        accessibilityLabel={`Inspect chart values, ${selected.label}${selected.incomplete ? ", incomplete" : ""}`} onPress={inspect} />
      <View accessibilityLiveRegion="polite">
        {selected.exact ? selected.exact.map(({ label, value, tone }) => <MoneyRow key={label} title={label} amount={value} tone={tone} />) :
          names.length === 1 ? <Amount value={selected.detail} /> : <Copy>{selected.detail}</Copy>}
      </View>
      {onDrill && <Action kind="text" label={drillLabel} onPress={() => onDrill(index)} />}
    </Card>}
    {valuesOpen && <Picker title="Chart values" ordered
      options={points.map((point, i) => ({ id: String(i), label: point.label + (point.incomplete ? " · Incomplete" : ""), detail: point.detail }))}
      selected={String(index)} choose={(value) => choose(Number(value))} close={() => setValuesOpen(false)} />}
  </>;
}

function CashFlowMarker({ x, y, series, color, surface, selected = false, incomplete = false }: {
  x: number; y: number; series: typeof cashFlowMarkerOrder[number]; color: string; surface: string; selected?: boolean; incomplete?: boolean;
}) {
  const { radius, ...paint } = cashFlowMarkerStyle(series, selected, incomplete, color, surface);
  return series === 1
    ? <Path d={`M${x},${y - radius}L${x + radius},${y}L${x},${y + radius}L${x - radius},${y}Z`} {...paint} />
    : <Circle cx={x} cy={y} r={radius} {...paint} />;
}
