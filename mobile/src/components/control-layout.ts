const selectorChromeWidth = 34;
export const selectorPairGap = 8;

export function selectorPairWidths(labels: readonly [number, number], width: number, fontScale: number) {
  const widths = labels.map((text) => Math.max(48, Math.ceil(text + selectorChromeWidth)));
  return fontScale > 1.25 || widths[0] + widths[1] + selectorPairGap > width ? null : widths;
}

export function segmentsStack(wordWidths: readonly number[], count: number, width: number, icons: boolean) {
  const segmentWidth = Math.max(48, Math.ceil(Math.max(0, ...wordWidths) + (icons ? 35 : 16)));
  return segmentWidth * count + 6 + (count - 1) * 3 > width;
}
