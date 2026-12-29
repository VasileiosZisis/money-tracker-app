import { AccountApiError, type InsightsData, type InsightsQuery } from "../auth/account-api";
import type { HistoryView } from "./finance-context";
import { formatMoney, formatPeriod } from "./format";

export const cashFlowPeriods = ["3", "6", "12"] as const;
export type CashFlowPeriod = typeof cashFlowPeriods[number];
export const defaultCashFlowPeriod: CashFlowPeriod = "6";

type AccountClock = Pick<InsightsData, "localDate" | "currentMonth" | "currency"> & { timeZone: string | null };
type CashFlowResult = InsightsData["monthlyResult"];
type CashFlowMonth = CashFlowResult["months"][number];

export function cashFlowQuery(period: CashFlowPeriod, clock: AccountClock, categoryId?: string,
  changeWindow?: InsightsQuery["changeWindow"], pair?: string) {
  const changeMonth = changeWindow === 1 ? pair : undefined;
  const query: InsightsQuery = { period: period === "3" ? 3 : period === "12" ? 12 : 6,
    ...(categoryId ? { categoryId } : {}), ...(changeWindow ? { changeWindow } : {}), ...(changeMonth ? { changeMonth } : {}) };
  return {
    query,
    key: ["finance", "insights", clock.localDate, clock.currentMonth, clock.currency, clock.timeZone,
      query.period, changeWindow ?? null, changeMonth ?? null, categoryId ?? null] as const,
  };
}

type InsightsKey = ReturnType<typeof cashFlowQuery>["key"];

export function sameInsightsClock(left: InsightsKey, right?: readonly unknown[]) {
  return right?.length === left.length && left.slice(0, 6).every((part, index) => right[index] === part);
}

export function sameInsightsPeriod(left: InsightsKey, right?: readonly unknown[]) {
  return sameInsightsClock(left, right) && left[6] === right?.[6];
}

export function sameInsightsComparison(left: InsightsKey, right?: readonly unknown[]) {
  return sameInsightsClock(left, right) && left[7] === right?.[7] && left[8] === right[8];
}

export function matchCashFlowResponse(data: InsightsData, query: InsightsQuery, clock: AccountClock, recheckAccount: () => void) {
  if (data.selection.period !== query.period) throw new AccountApiError("INVALID_RESPONSE");
  if ((data.selection.selectedCategoryId ?? null) !== null && data.selection.selectedCategoryId !== query.categoryId) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  const { drivers } = data;
  if (drivers && (drivers.window !== data.selection.changeWindow || drivers.selectedTargetMonth !== data.selection.changeMonth
    || (query.changeWindow !== undefined && drivers.availableWindows.includes(query.changeWindow) && drivers.window !== query.changeWindow)
    || (query.changeMonth && drivers.window === 1 && drivers.availableTargetMonths.includes(query.changeMonth)
      && drivers.selectedTargetMonth !== query.changeMonth))) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  if (data.localDate !== clock.localDate || data.currentMonth !== clock.currentMonth || data.currency !== clock.currency) {
    // The endpoint uses its own clock. A request can straddle account-local midnight.
    recheckAccount();
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return data;
}

export function inspectedCashFlowMonth<T extends { month: string; isCurrentMonth: boolean }>(months: readonly T[], remembered?: string) {
  return months.find((point) => point.month === remembered)
    ?? months.find((point) => point.isCurrentMonth)
    ?? months.at(-1);
}

export function cashFlowTransactionFilters(point: CashFlowMonth): HistoryView {
  // Start with just the month. Net result uses every income and expense category.
  return { month: point.month };
}

const isZero = (amount: string) => /^-?0+\.0+$/.test(amount);

export function signedResult(amount: string, currency: string) {
  if (amount.startsWith("-")) return { label: formatMoney(amount, currency), tone: "destructive" as const };
  if (isZero(amount)) return { label: formatMoney(amount, currency), tone: "foreground" as const };
  return { label: "+" + formatMoney(amount, currency), tone: "success" as const };
}

export function insightsCoverage(history: InsightsData["history"]) {
  const { coveredRange, requestedRange } = history;
  return {
    requestedRange: insightsRangeLabel(requestedRange.startMonth, requestedRange.endMonth),
    coveredRange: coveredRange && insightsRangeLabel(coveredRange.startMonth, coveredRange.endMonth),
  };
}

export function insightsRangeLabel(start: string, end: string) {
  return start === end ? formatPeriod(start) : `${formatPeriod(start)} – ${formatPeriod(end)}`;
}

export function cashFlowPresentation(data: InsightsData) {
  const { history, monthlyResult, currency } = data;
  const { typicalMonthlyResult, breakEvenGap } = monthlyResult;
  return {
    ...insightsCoverage(history),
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
