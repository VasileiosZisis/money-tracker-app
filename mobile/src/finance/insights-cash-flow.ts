import { AccountApiError, type InsightsData, type InsightsQuery } from "../auth/account-api";
import type { HistoryView } from "./finance-context";
import { formatMoney, formatPeriod } from "./format";

export const cashFlowPeriods = ["3", "6", "12"] as const;
export type CashFlowPeriod = typeof cashFlowPeriods[number];
export const defaultCashFlowPeriod: CashFlowPeriod = "6";

type AccountClock = Pick<InsightsData, "localDate" | "currentMonth" | "currency"> & { timeZone: string | null };
type CashFlowResult = InsightsData["monthlyResult"];
type CashFlowMonth = CashFlowResult["months"][number];

export function cashFlowQuery(period: CashFlowPeriod, clock: AccountClock) {
  const query: InsightsQuery = { period: period === "3" ? 3 : period === "12" ? 12 : 6 };
  return {
    query,
    key: ["finance", "insights", query.period, clock.localDate, clock.currentMonth, clock.currency, clock.timeZone] as const,
  };
}

export function matchCashFlowResponse(data: InsightsData, query: InsightsQuery, clock: AccountClock, recheckAccount: () => void) {
  if (data.selection.period !== query.period) throw new AccountApiError("INVALID_RESPONSE");
  if (data.localDate !== clock.localDate || data.currentMonth !== clock.currentMonth || data.currency !== clock.currency) {
    // The endpoint uses its own clock. A request can straddle account-local midnight.
    recheckAccount();
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return data;
}

export function inspectedCashFlowMonth(months: readonly CashFlowMonth[], remembered?: string) {
  return months.find((point) => point.month === remembered)
    ?? months.find((point) => point.isCurrentMonth)
    ?? months.at(-1);
}

export function cashFlowTransactionFilters(point: CashFlowMonth): HistoryView {
  // Start with just the month. Net result uses every income and expense category.
  return { month: point.month };
}

const isZero = (amount: string) => /^-?0+\.0+$/.test(amount);

function signedResult(amount: string, currency: string) {
  if (amount.startsWith("-")) return { label: formatMoney(amount, currency), tone: "destructive" as const };
  if (isZero(amount)) return { label: formatMoney(amount, currency), tone: "foreground" as const };
  return { label: "+" + formatMoney(amount, currency), tone: "success" as const };
}

export function cashFlowPresentation(data: InsightsData) {
  const { history, monthlyResult, currency } = data;
  const { typicalMonthlyResult, breakEvenGap } = monthlyResult;
  const { coveredRange, requestedRange } = history;
  const rangeLabel = (range: NonNullable<typeof coveredRange>) => range.startMonth === range.endMonth
    ? formatPeriod(range.startMonth)
    : `${formatPeriod(range.startMonth)} – ${formatPeriod(range.endMonth)}`;
  return {
    requestedRange: rangeLabel(requestedRange),
    coveredRange: coveredRange && rangeLabel(coveredRange),
    typical: typicalMonthlyResult === null ? null : signedResult(typicalMonthlyResult, currency),
    gap: breakEvenGap !== null && !isZero(breakEvenGap) ? formatMoney(breakEvenGap, currency) : null,
    points: monthlyResult.months.map((point) => {
      const { month, totalIncome, totalExpenses, result, isCurrentMonth } = point;
      const net = signedResult(result, currency);
      const exact = [
        { label: "Income", value: formatMoney(totalIncome, currency) },
        { label: "Spending", value: formatMoney(totalExpenses, currency) },
        { label: "Net result", value: net.label, tone: net.tone },
      ];
      return {
        label: formatPeriod(month),
        values: [Number(totalIncome), Number(totalExpenses)], // Chart geometry only.
        exact,
        detail: exact.map(({ label, value }) => `${label} ${value}`).join(" · "),
        incomplete: isCurrentMonth,
      };
    }),
  };
}
