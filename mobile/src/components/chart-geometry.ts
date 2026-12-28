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

export function chartPointBounds(left: number, right: number, count: number, vertical: boolean) {
  const barWidth = vertical && count > 0 ? Math.min(20, (right - left) / count * 0.55) : 0;
  const inset = barWidth > 0 ? barWidth / 2 + 1 : 0;
  return { pointLeft: left + inset, pointRight: right - inset, barWidth };
}

export function chartLabelIndices(count: number, width: number, minGap: number) {
  if (count <= 1) return count === 1 ? [0] : [];
  const slots = Math.max(1, Math.min(count - 1, Math.floor(width / minGap)));
  return Array.from({ length: slots + 1 }, (_, index) => Math.round(index / slots * (count - 1)));
}

export function showLineMarker(selected: boolean, incomplete: boolean,
  previous: number | null | undefined, next: number | null | undefined) {
  return selected || incomplete || (!Number.isFinite(previous) && !Number.isFinite(next));
}

// Draw the larger diamond first so an equal-valued income circle stays visible.
export const cashFlowMarkerOrder = [1, 0] as const;

export function cashFlowMarkerStyle(series: typeof cashFlowMarkerOrder[number], selected: boolean, incomplete: boolean,
  color: string, surface: string) {
  const radius = series === 1 ? (selected ? 8 : 6) : (selected ? 3.8 : 3.2);
  // A surface-colored ring separates the completed circle from the diamond
  // at an overlap, including when both series appear similar in monochrome.
  return { radius, fill: incomplete ? surface : color, stroke: series === 0 && !incomplete ? surface : color, strokeWidth: 1.4 };
}
