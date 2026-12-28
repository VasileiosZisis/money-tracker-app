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

/** Match web currency display precision using decimal digits, including ties. */
export function formatInsightMoney(value: string, currency: string, locale?: string) {
  const precision = insightCurrencyDigits(currency);
  const [mantissa, exponent = "0"] = value.toLowerCase().split("e");
  const negative = mantissa.startsWith("-");
  const [whole, fraction = ""] = (negative ? mantissa.slice(1) : mantissa).split(".");
  const digits = whole + fraction;
  const cut = whole.length + Number(exponent) + precision;
  // Keep the serialized value printable without expanding a malformed exponent.
  if (cut > 1000) return `${currency} ${value}`;
  // Only indices and the rounding digit become numbers. The amount stays exact.
  const kept = cut <= 0 ? "0" : digits.slice(0, cut).padEnd(cut, "0");
  const rounded = (BigInt(kept) + (cut >= 0 && digits[cut] >= "5" ? 1n : 0n)).toString().padStart(precision + 1, "0");
  const amount = precision === 0 ? rounded : `${rounded.slice(0, -precision)}.${rounded.slice(-precision)}`;
  return formatMoney((negative ? "-" : "") + amount, currency, locale, precision);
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
