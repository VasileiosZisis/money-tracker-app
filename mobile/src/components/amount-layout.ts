export function isNumericDisplay(value: string) {
  return /\p{Decimal_Number}/u.test(value);
}

export function intactAmountWidth(value: string, textSize: number, fontScale: number) {
  const characters = [...value.replace(/\p{Cf}/gu, "")].length;
  return Math.ceil(characters * textSize * fontScale * 0.615) + 4;
}

export function stackFinancialRow(value: string, title: string, width: number, fontScale: number) {
  const titleSpace = Math.min(140, Math.max(70, title.length * 6.5 * fontScale));
  return fontScale > 1.25 || (isNumericDisplay(value) && intactAmountWidth(value, 16, fontScale) + titleSpace + 20 > width);
}
