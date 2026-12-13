/** Exact decimal strings supplied here have already been rounded to display precision. */
export function formatExactMoney(formatter: Intl.NumberFormat, amount: string) {
  const negative = amount.startsWith("-");
  const [whole, fraction = ""] = (negative ? amount.slice(1) : amount).split(".");
  const units = BigInt(whole);
  const signed = negative ? (whole === "0" ? -0 : -units) : units;
  const { locale, numberingSystem, maximumFractionDigits } = formatter.resolvedOptions();
  const digits = new Intl.NumberFormat(locale, { numberingSystem, useGrouping: false });
  return formatter.formatToParts(signed).map((part) => part.type === "fraction"
    ? [...fraction.padEnd(maximumFractionDigits ?? 2, "0")].map((digit) => digits.format(Number(digit))).join("")
    : part.value).join("");
}
