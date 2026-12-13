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

export function chartLabelIndices(count: number, width: number, minGap: number) {
  if (count <= 1) return count === 1 ? [0] : [];
  const slots = Math.max(1, Math.min(count - 1, Math.floor(width / minGap)));
  return Array.from({ length: slots + 1 }, (_, index) => Math.round(index / slots * (count - 1)));
}

export function showLineMarker(selected: boolean, incomplete: boolean,
  previous: number | null | undefined, next: number | null | undefined) {
  return selected || incomplete || (!Number.isFinite(previous) && !Number.isFinite(next));
}
