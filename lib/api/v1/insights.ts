import "server-only";

import { loadInsights } from "@/lib/server/insights-reads";
import { mobileInsightsQuery } from "@/lib/validators/insights";
import { boundedFinancialGet } from "./financial-reads";
import { apiData, apiError } from "./http";

export function serializeInsights(insights: Awaited<ReturnType<typeof loadInsights>>) {
  const { currency, localDate, currentMonth, selection, history, categories,
    monthlyResult, consistency, composition, categoryTrend, drivers, unusualMonths, yearOverYear } = insights;
  return {
    currency, localDate, currentMonth, selection, history,
    expenseCategories: categories.map(({ id, name, isArchived }) => ({ id, name, isArchived })),
    monthlyResult, consistency, categoryTrend, drivers, unusualMonths, yearOverYear,
    composition: {
      totalExpenses: composition.totalExpenses,
      categories: composition.categories.map((row) => ({ ...row, sharePercent: row.sharePercent.toFixed(1) })),
    },
  };
}

export const insightsGet = boundedFinancialGet(
  Object.keys(mobileInsightsQuery.shape),
  async (id, tx, account, query) => {
    const parsed = mobileInsightsQuery.safeParse(Object.fromEntries(query));
    if (!parsed.success) {
      const fieldErrors = Object.fromEntries(parsed.error.issues.map((issue) => [issue.path[0], [issue.message]]));
      return apiError(id, "VALIDATION_FAILED", { fieldErrors });
    }
    return apiData(id, serializeInsights(await loadInsights(tx, account, parsed.data)));
  },
);
