import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { MobileTransaction } from "@/lib/auth/mobile/mobile-transaction";
import { shiftMonthKey } from "@/lib/balance/months";
import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import { db } from "@/lib/db";
import { buildLongTermPatternsInsight, LONG_TERM_PATTERN_MONTH_COUNT } from "@/lib/insights/long-term-patterns";
import {
  buildExactSpendingChangeInsight, buildIncomeSpendingConsistencyInsight, buildMonthlyResultInsight,
  buildSpendingCompositionInsight, buildSpendingInsight, type InsightsPeriod, type SpendingInsightTransaction,
} from "@/lib/insights/spending-history";
import { buildUnusualMonthsInsight } from "@/lib/insights/unusual-months";
import { getCompletedInsightsPeriodRange } from "@/lib/insights/view-state";
import { insightsStatements } from "./insights-statements";

type Snapshot = {
  firstActivityDate: string | null;
  categories: { id: string; name: string; isArchived: boolean; createdAt: string }[];
  actuals: { month: string; type: SpendingInsightTransaction["type"]; categoryId: string; amount: string }[];
};

type InsightsReader = Pick<MobileTransaction, "query">;

export const webInsightsReader: InsightsReader = {
  async query<Row extends object>(statement: Parameters<InsightsReader["query"]>[0], values = []) {
    if (statement !== "insightsSnapshot") throw new Error("Unsupported Insights statement");
    const rows = await db.$queryRawUnsafe<Row[]>(insightsStatements.insightsSnapshot[1], ...values);
    return { rows, rowCount: rows.length };
  },
};

export async function loadInsights(
  reader: InsightsReader,
  account: { userId: string; currency: string; timeZone: string; localDate: string },
  selection: { period: InsightsPeriod; categoryId?: string; changeWindow?: string; changeMonth?: string },
) {
  const { userId, currency, timeZone, localDate } = account;
  const { period } = selection;
  const currentMonth = localDate.slice(0, 7);
  const start = `${shiftMonthKey(currentMonth, -LONG_TERM_PATTERN_MONTH_COUNT)}-01`;
  const [snapshot] = (await reader.query<Snapshot>("insightsSnapshot", [userId, start, localDate])).rows;
  if (!snapshot) throw new Error("Insights snapshot is missing");

  const categories = snapshot.categories.map(({ createdAt, ...category }) => ({
    ...category, createdMonth: getLocalDateInTimeZone(timeZone, new Date(createdAt)).slice(0, 7),
  }));
  const selectedCategory = categories.find(({ id }) => id === selection.categoryId);
  const transactions = snapshot.actuals.map(({ month, amount, ...actual }) => ({
    ...actual, amount: new Prisma.Decimal(amount), localDate: `${month}-01`,
  }));
  const firstActivityMonth = snapshot.firstActivityDate?.slice(0, 7) ?? null;
  const inputs = { transactions, categories, firstActivityMonth, currentMonth, period };
  const monthlyResult = buildMonthlyResultInsight(inputs);
  const requestedRange = getCompletedInsightsPeriodRange(currentMonth, period);
  const earliest = monthlyResult.months[0];
  const drivers = buildExactSpendingChangeInsight({
    ...inputs, requestedWindow: selection.changeWindow, requestedTargetMonth: selection.changeMonth,
  });
  return {
    currency, localDate, currentMonth,
    selection: {
      period, selectedCategoryId: selectedCategory?.id ?? null,
      changeWindow: drivers.window, changeMonth: drivers.selectedTargetMonth,
    },
    history: {
      requestedRange,
      coveredRange: earliest && !earliest.isCurrentMonth
        ? { startMonth: earliest.month, endMonth: requestedRange.endMonth } : null,
      completedMonthCount: monthlyResult.completedMonthCount,
    },
    categories, selectedCategory, monthlyResult, drivers,
    consistency: buildIncomeSpendingConsistencyInsight(inputs),
    composition: buildSpendingCompositionInsight(inputs),
    unusualMonths: buildUnusualMonthsInsight(inputs),
    yearOverYear: buildLongTermPatternsInsight(inputs),
    categoryTrend: selectedCategory ? buildSpendingInsight({
      ...inputs, categoryId: selectedCategory.id, categoryCreatedMonth: selectedCategory.createdMonth,
    }) : null,
  };
}
