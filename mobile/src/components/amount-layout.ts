export function isNumericDisplay(value: string) {
  return /\p{Decimal_Number}/u.test(value);
}

export function intactAmountWidth(value: string, textSize: number, fontScale: number) {
  const characters = [...value.replace(/\p{Cf}/gu, "")].length;
  return Math.ceil(characters * textSize * fontScale * 0.615) + 4;
}

export function needsAmountInspection(measuredWidth: number | undefined, availableWidth: number) {
  return measuredWidth !== undefined && availableWidth > 0 && measuredWidth > availableWidth;
}

export function amountWithInspectionBreaks(value: string) {
  // Give native line wrapping a break opportunity after grouping marks while
  // leaving the final fractional digits together. The original string is copied.
  return value.replace(/(\p{Decimal_Number})([,.'’\u00a0\u202f\u066c])(?=\p{Decimal_Number}{2,3}[^\p{Decimal_Number}]\p{Decimal_Number})/gu,
    "$1$2\u200b");
}

export function stackFinancialRow(value: string, title: string, width: number, fontScale: number) {
  const titleSpace = Math.min(140, Math.max(70, title.length * 6.5 * fontScale));
  return fontScale > 1.25 || (isNumericDisplay(value) && intactAmountWidth(value, 16, fontScale) + titleSpace + 20 > width);
}
