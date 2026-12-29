import type { InsightsData } from "../auth/account-api";
import type { HistoryView } from "./finance-context";
import { formatMoney, formatPeriod } from "./format";

type Trend = NonNullable<InsightsData["categoryTrend"]>;
type ConsistencyMetric = NonNullable<InsightsData["consistency"]["income"]>;

const currencyDigits = new Map<string, number>();

function insightCurrencyDigits(currency: string) {
  let precision = currencyDigits.get(currency);
  if (precision === undefined) {
    precision = new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    currencyDigits.set(currency, precision);
  }
  return precision;
}

function decimalParts(value: string) {
  const [mantissa, exponent = "0"] = value.toLowerCase().split("e");
  const negative = mantissa.startsWith("-");
  const [whole, fraction = ""] = (negative ? mantissa.slice(1) : mantissa).split(".");
  return { digits: whole + fraction, point: whole.length + Number(exponent), negative };
}

function roundedDecimal(value: string, precision: number) {
  const { digits, point, negative } = decimalParts(value);
  const cut = point + precision;
  // Keep the serialized value printable without expanding a malformed exponent.
  if (cut > 1000) return null;
  // Only indices and the rounding digit become numbers. The amount stays exact.
  const kept = cut <= 0 ? "0" : digits.slice(0, cut).padEnd(cut, "0");
  const rounded = (BigInt(kept) + (cut >= 0 && digits[cut] >= "5" ? 1n : 0n)).toString().padStart(precision + 1, "0");
  const amount = precision === 0 ? rounded : `${rounded.slice(0, -precision)}.${rounded.slice(-precision)}`;
  return (negative ? "-" : "") + amount;
}

/** Match web currency display precision using decimal digits, including ties. */
export function formatInsightMoney(value: string, currency: string, locale?: string) {
  const precision = insightCurrencyDigits(currency);
  const amount = roundedDecimal(value, precision);
  return amount === null ? `${currency} ${value}` : formatMoney(amount, currency, locale, precision);
}

export function insightDecimalSign(value: string) {
  const [mantissa] = value.toLowerCase().split("e");
  return /[1-9]/.test(mantissa) ? (mantissa.startsWith("-") ? -1 : 1) : 0;
}

export function formatExactInsightMoney(value: string, currency: string, signed = false, locale?: string) {
  const { digits, point } = decimalParts(value);
  const sign = insightDecimalSign(value);
  const prefix = signed && sign > 0 ? "+" : "";
  if (sign === 0) return formatInsightMoney("0", currency, locale);
  const precision = Math.max(insightCurrencyDigits(currency), digits.replace(/0+$/, "").length - point);
  // Use the authoritative scientific representation if Intl's fraction limit is exceeded.
  if (precision > 20 || point + precision > 1000) return `${prefix}${value} ${currency}`;
  const amount = roundedDecimal(value, precision);
  return amount === null ? `${prefix}${value} ${currency}` : prefix + formatMoney(amount, currency, locale, precision);
}

export function formatInsightPercent(value: string, locale?: string) {
  const sign = insightDecimalSign(value);
  const prefix = sign < 0 ? "−" : sign > 0 ? "+" : "";
  const rounded = roundedDecimal(value.replace(/^-/, ""), 1);
  if (rounded === null) return `${prefix}${value.replace(/^-/, "")}%`;
  const decimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }).formatToParts(0.1)
    .find(({ type }) => type === "decimal")?.value ?? ".";
  return prefix + (sign !== 0 && rounded === "0.0" ? "<0.1" : rounded).replace(".", decimal) + "%";
}

export function consistencyGeometry(metric: ConsistencyMetric) {
  const [min, max, lower, upper, median] = [metric.minimum, metric.maximum, metric.lowerQuartile,
    metric.upperQuartile, metric.typical].map(Number);
  const position = (value: number) => min === max ? 50 : (value - min) / (max - min) * 100;
  return { collapsed: min === max, middleStart: position(lower), middleEnd: position(upper), median: position(median) };
}

export const variationLabels = {
  LOW: "Low variation", MODERATE: "Moderate variation", HIGH: "High variation",
  INTERMITTENT: "Intermittent", NO_ACTIVITY: "No activity",
} as const;

export function categoryComparison(difference: Trend["differenceFromTypical"], currency: string) {
  if (difference === null) return { value: null, description: "Complete a tracked month to establish a comparison." };
  if (/^-?0\.00$/.test(difference)) return { value: formatInsightMoney("0", currency), description: "Equal to typical spending" };
  return { value: formatInsightMoney(difference.replace(/^-/, ""), currency),
    description: difference.startsWith("-") ? "Below typical spending" : "Above typical spending" };
}

export function categoryTrendPoint(point: Trend["months"][number], currency: string) {
  const exact = [
    { label: "Category spending", value: formatInsightMoney(point.categorySpending, currency) },
    { label: "Total expenses", value: formatInsightMoney(point.totalExpenses, currency) },
    { label: "Actual net", value: formatInsightNet(point.actualNet, currency) },
  ];
  return { label: formatPeriod(point.month), values: [Number(point.categorySpending)], exact,
    detail: exact.map(({ label, value }) => `${label} ${value}`).join(" · "), incomplete: point.isCurrentMonth };
}

export function formatInsightNet(net: string, currency: string) {
  if (/^-?0\.00$/.test(net)) return formatInsightMoney("0", currency);
  const negative = net.startsWith("-");
  const absolute = negative ? net.slice(1) : net;
  const display = formatInsightMoney(absolute, currency);
  if (display === formatInsightMoney("0", currency)) {
    const digits = insightCurrencyDigits(currency);
    const unit = digits ? "0." + "0".repeat(digits - 1) + "1" : "1";
    return (negative ? "−<" : "+<") + formatMoney(unit, currency, undefined, digits);
  }
  return negative ? formatInsightMoney(net, currency) : "+" + display;
}

export function categoryTrendFilters(month: string, categoryId: string): HistoryView {
  return { month, type: "EXPENSE", categoryId };
}
