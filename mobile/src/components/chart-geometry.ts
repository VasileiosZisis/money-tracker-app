export function chartAxis(values: readonly number[], includeZero = false) {
  const finite = values.filter(Number.isFinite);
  let min = finite.length ? Math.min(...finite) : 0;
  let max = finite.length ? Math.max(...finite) : 0;
  if (includeZero) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  if (min === max) {
    const padding = min === 0 ? 1 : Math.abs(min) * 0.1;
    min -= padding;
    max += padding;
  }
  const interval = (max - min) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(interval));
  const step = ([1, 2, 2.5, 5, 10].find((item) => item >= interval / magnitude) ?? 10) * magnitude;
  const floor = Math.floor(min / step);
  const ceiling = Math.ceil(max / step);
  const low = !includeZero && min > 0 && floor === 0 ? min / 2 : floor * step;
  const high = !includeZero && max < 0 && ceiling === 0 ? max / 2 : ceiling * step;
  return {
    low, high,
    ticks: Array.from({ length: ceiling - floor + 1 }, (_, idx) => (floor + idx) * step)
      .filter((tick) => tick >= low && tick <= high),
  };
}

export function chartIndexAt(x: number, left: number, right: number, count: number) {
  if (count < 2 || right <= left) return 0;
  return Math.max(0, Math.min(count - 1, Math.round((x - left) / (right - left) * (count - 1))));
}

export function chartPointX(index: number, left: number, right: number, count: number) {
  return count < 2 ? (left + right) / 2 : left + index / (count - 1) * (right - left);
}

export function chartPointBounds(left: number, right: number, count: number, vertical: boolean, markerExtent = 0) {
  const barWidth = vertical && count > 0 ? Math.min(20, (right - left) / count * 0.55) : 0;
  const inset = barWidth > 0 ? barWidth / 2 + 1 : markerExtent > 0 ? Math.ceil(markerExtent) + 1 : 0;
  return { pointLeft: left + inset, pointRight: right - inset, barWidth };
}

export function chartTicks(centers: readonly number[], widths: readonly number[], viewport: number, gap = 4) {
  const fitted = centers.flatMap((x, index) => {
    const width = widths[index];
    const left = x - width / 2;
    const right = x + width / 2;
    return width > 0 && left >= 0 && right <= viewport ? [{ index, left, right, width }] : [];
  });
  if (fitted.length < 2) return fitted;

  // Keep the latest label. Fill the space before it in chronological order.
  const last = fitted[fitted.length - 1];
  const visible: typeof fitted = [];
  let previousRight = -gap;
  for (const tick of fitted.slice(0, -1)) {
    if (tick.left < previousRight + gap || tick.right + gap > last.left) continue;
    visible.push(tick);
    previousRight = tick.right;
  }
  return [...visible, last];
}

export function chartMonthLabels(months: readonly string[], locale?: string) {
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const yearFormat = new Intl.DateTimeFormat(locale, { year: "numeric", timeZone: "UTC" });
  const groups: { year: string; first: string; last: string }[] = [];
  const labels = months.map((month) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    const label = monthFormat.format(date);
    const year = yearFormat.format(date);
    const group = groups[groups.length - 1];
    if (group?.year === year) group.last = label;
    else groups.push({ year, first: label, last: label });
    return label;
  });
  if (groups.length > 2) {
    // Long balance ranges need each visible tick to identify its own year.
    const format = new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" });
    return { labels: months.map((month) => format.format(new Date(`${month}-01T00:00:00Z`))), yearLabels: [] };
  }
  const yearLabels = groups.map(({ year, first, last }) => groups.length === 1 ? year :
    `${year} · ${first === last ? first : `${first}–${last}`}`);
  return { labels, yearLabels };
}

export function showLineMarker(selected: boolean, incomplete: boolean,
  previous: number | null | undefined, next: number | null | undefined) {
  return selected || incomplete || (!Number.isFinite(previous) && !Number.isFinite(next));
}

export function showCashFlowTickMarker(index: number, selected: number, keep: boolean, labeledPoints: ReadonlySet<number>) {
  return index !== selected && (keep || labeledPoints.has(index));
}

// Draw the larger diamond first so an equal-valued income circle stays visible.
export const cashFlowMarkerOrder = [1, 0] as const;
export const lineMarkerStroke = 1.4;
export const selectedLineMarkerRadius = 4.5;

export function selectedChartMarkerExtent(distinguishSeries: boolean) {
  if (!distinguishSeries) return selectedLineMarkerRadius + lineMarkerStroke / 2;
  const { radius, strokeWidth } = cashFlowMarkerStyle(1, true, false, "", "");
  // The outline of the diamond has a right-angle miter at each tip.
  return radius + strokeWidth / Math.SQRT2;
}

export function cashFlowMarkerStyle(series: typeof cashFlowMarkerOrder[number], selected: boolean, incomplete: boolean,
  color: string, surface: string) {
  const radius = series === 1 ? (selected ? 8 : 6) : (selected ? 3.8 : 3.2);
  // A surface-colored ring separates the completed circle from the diamond
  // at an overlap, including when both series appear similar in monochrome.
  return { radius, fill: incomplete ? surface : color, stroke: series === 0 && !incomplete ? surface : color, strokeWidth: lineMarkerStroke };
}
