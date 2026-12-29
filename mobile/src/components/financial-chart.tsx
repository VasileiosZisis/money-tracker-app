import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture, useTapGesture, useExclusiveGestures } from "react-native-gesture-handler";
import Svg, { G, Circle, Line, Path, Rect, Text } from "react-native-svg";

import { Action, Amount, Card, Copy, MoneyRow, Picker } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";
import { cashFlowMarkerOrder, cashFlowMarkerStyle, chartAxis, chartIndexAt, chartMonthLabels,
  chartPointBounds, chartPointX, chartTicks, lineMarkerStroke, selectedChartMarkerExtent, selectedLineMarkerRadius,
  showCashFlowTickMarker, showLineMarker } from "./chart-geometry";

export type FinancialChartPoint = {
  label: string;
  tickLabel?: string;
  month?: string;
  values: readonly (number | null)[];
  detail: string;
  exact?: readonly { label: string; value: string; tone?: "success" | "destructive" | "foreground" }[];
  incomplete?: boolean;
};

export function InspectChart({ points, names, selectedIndex, initialIndex, onInspect, onDrill, drillLabel = "View transactions for this period",
  vertical, reference, semanticMoney, distinguishSeries, showLegend = true, currency = "USD" }: {
  points: readonly FinancialChartPoint[]; names: readonly string[]; onInspect?: (index: number) => void; onDrill?: (index: number) => void;
  drillLabel?: string; distinguishSeries?: boolean;
  vertical?: boolean; reference?: number; selectedIndex?: number; initialIndex?: number; showLegend?: boolean; semanticMoney?: boolean; currency?: string;
}) {
  const { palette, fontsLoaded } = useAppearance();
  const [valuesOpen, setValuesOpen] = useState(false);
  const seriesColors = useMemo(() => semanticMoney ? [palette.success, palette.destructive] : palette.charts, [semanticMoney, palette]);
  const { fontScale, width: screen } = useWindowDimensions();
  const [picked, setPicked] = useState<number>();
  const [measured, setMeasured] = useState(0);
  const [labelMetrics, setLabelMetrics] = useState<Record<string, { width: number; height: number }>>({});
  const index = Math.min(Math.max(0, selectedIndex ?? picked ?? initialIndex ?? points.length - 1), points.length - 1);
  const selected = points[index];
  const handledIndex = useRef(index);
  useEffect(() => { handledIndex.current = index; }, [index]);
  const labelSize = 10 * Math.min(fontScale, 1.5);
  const width = measured || Math.max(130, screen - 64);
  const bottom = names.length === 1 && !vertical ? 102 : 132;
  const calendar = useMemo(() => {
    const months = points.map(({ month }) => month ?? "");
    return months.length && months.every(Boolean) ? chartMonthLabels(months) : undefined;
  }, [points]);
  const tickLabels = calendar?.labels ?? points.map((point) => point.tickLabel ?? point.label);
  const metricKey = (label: string) => `${fontScale}/${fontsLoaded}/${label}`;
  const metrics = tickLabels.map((label) => labelMetrics[metricKey(label)]);
  const tickWidths = metrics.map((metric) => metric?.width ?? 0);
  const markerExtent = vertical ? 0 : selectedChartMarkerExtent(!!distinguishSeries);
  const endLabelInset = Math.min(width / 6, (tickWidths[tickWidths.length - 1] ?? 0) / 2 + 2);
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
    // The tick labels are anchored 5 dp left of the grid. Inset line points
    // inside both grid ends for the full selected shape, including its stroke.
    // The endpoint centers also drive the horizontal labels and gesture math.
    const markerInset = markerExtent > 0 ? Math.ceil(markerExtent) + 1 : 0;
    const right = Math.max(left + 25, width - Math.max(18, endLabelInset - markerInset));
    const { pointLeft, pointRight, barWidth } = chartPointBounds(left, right, points.length, !!vertical, markerExtent);
    const top = 10;
    const scale = (y: number) => bottom - (y - axis.low) / (axis.high - axis.low) * (bottom - top);
    const dx = (i: number) => chartPointX(i, pointLeft, pointRight, points.length);
    const ticks = axis.ticks.map((tick, i) => ({ tick, label: labels[i - 1] === labels[i] ? "" : labels[i], y: scale(tick) }));
    const series = names.map((_, seriesIndex) => {
      const paths = { complete: "", incomplete: "" };
      const markers: { index: number; x: number; y: number; hollow: boolean; keep: boolean }[] = [];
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
        const keep = showLineMarker(false, point.incomplete ?? false, previous, next);
        if (keep || distinguishSeries) {
          markers.push({ index: i, x, y, hollow: !!point.incomplete, keep });
        }
      });
      return { paths, markers };
    });
    return { top, left, pointLeft, pointRight, barWidth, dx, scale, ticks, series };
  }, [bottom, currency, distinguishSeries, endLabelInset, labelSize, markerExtent, names, points, reference, semanticMoney, vertical, width]);
  const { top, left, pointLeft, pointRight, barWidth, dx, scale, ticks, series } = geometry;
  const axisLabels = metrics.every(Boolean) ? chartTicks(points.map((_, i) => dx(i)), tickWidths, width) : [];
  const labeledPoints = new Set(axisLabels.map((label) => label.index));
  const axisHeight = Math.max(18, ...metrics.map((metric) => metric?.height ?? 0));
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
        <Svg width={width} height={bottom + Math.max(Math.ceil(labelSize * 0.6) + 2, Math.ceil(markerExtent) + 1)} pointerEvents="none">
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
                  <Circle key={point} cx={x} cy={y} r={3} fill={hollow ? palette.surface : color} stroke={color} strokeWidth={lineMarkerStroke} />)}
              </G>;
            })}
            {distinguishSeries ? cashFlowMarkerOrder.map((i) => {
              const style = { series: i, color: seriesColors[i], surface: palette.surface };
              const value = selected.values[i];
              return <G key={i}>
                {series[i]?.markers.filter((point) => showCashFlowTickMarker(point.index, index, point.keep, labeledPoints))
                  .map(({ index: month, x, y, hollow }) =>
                  <CashFlowMarker key={month} x={x} y={y} incomplete={hollow} {...style} />)}
                {value != null && Number.isFinite(value) && <CashFlowMarker x={activeX} y={scale(value)}
                  selected incomplete={selected.incomplete} {...style} />}
              </G>;
            }) : selected.values.map((value, i) => {
              if (value === null || !Number.isFinite(value)) return null;
              const color = seriesColors[i % seriesColors.length];
              return <Circle key={i} cx={activeX} cy={scale(value)} r={selectedLineMarkerRadius}
                fill={selected.incomplete ? palette.surface : color} stroke={palette.foreground} strokeWidth={lineMarkerStroke} />;
            })}
          </>}
        </Svg>
        <View pointerEvents="none" style={{ height: axisHeight, direction: "ltr" }}>
          {axisLabels.map(({ index: tickIndex, left: tickLeft, width: tickWidth }) => <Copy key={tickIndex}
            variant="small" tone="mutedForeground" numberOfLines={1}
            style={[styles.tick, { position: "absolute", left: tickLeft, width: tickWidth, textAlign: "center" }]}>
            {tickLabels[tickIndex]}
          </Copy>)}
        </View>
        <View pointerEvents="none" style={styles.labelProbe}>
          <View style={styles.labelProbeContent}>{[...new Set(tickLabels)].map((label) => {
            const key = metricKey(label);
            if (labelMetrics[key]) return null;
            return <Copy key={key} variant="small" numberOfLines={1} style={styles.tick} onTextLayout={({ nativeEvent }) => {
              const line = nativeEvent.lines[0];
              if (!line?.width) return;
              const metric = { width: Math.ceil(line.width) + 4, height: Math.ceil(line.height) + 2 };
              setLabelMetrics((previous) => previous[key] ? previous : { ...previous, [key]: metric });
            }}>{label}</Copy>;
          })}</View>
        </View>
      </View>
    </GestureDetector>
    {calendar && calendar.yearLabels.length > 0 && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.years}>
      {calendar.yearLabels.map((label) => <Copy key={label} variant="small" tone="mutedForeground">{label}</Copy>)}
    </View>}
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

const styles = StyleSheet.create({
  tick: { includeFontPadding: false },
  labelProbe: { position: "absolute", width: 0, height: 0, opacity: 0, overflow: "hidden" },
  labelProbeContent: { position: "absolute", top: 0, left: 0, width: 4096 },
  years: { direction: "ltr", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 16, rowGap: 4 },
});

function CashFlowMarker({ x, y, series, color, surface, selected = false, incomplete = false }: {
  x: number; y: number; series: typeof cashFlowMarkerOrder[number]; color: string; surface: string; selected?: boolean; incomplete?: boolean;
}) {
  const { radius, ...paint } = cashFlowMarkerStyle(series, selected, incomplete, color, surface);
  return series === 1
    ? <Path d={`M${x},${y - radius}L${x + radius},${y}L${x},${y + radius}L${x - radius},${y}Z`} {...paint} />
    : <Circle cx={x} cy={y} r={radius} {...paint} />;
}
