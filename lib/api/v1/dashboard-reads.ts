import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { loadDashboardMonthData, loadDashboardTotalBalanceData, type DashboardMonthData } from "@/lib/server/dashboard-reads";
import { boundedFinancialGet } from "./financial-reads";
import { apiData, apiError } from "./http";

const money = (value: Prisma.Decimal) => value.toFixed(2);
const share = (value: Prisma.Decimal, total: Prisma.Decimal) =>
  total.isZero() ? "0.0" : value.div(total).mul(100).toFixed(1);

function pendingPlans(
  plans: DashboardMonthData["plannedBills"] | DashboardMonthData["plannedIncomes"],
  month: string,
) {
  const pending = plans.filter((plan) => plan.status !== "paid" && plan.status !== "received" && plan.status !== "skipped");
  return {
    state: plans.length === 0 ? "no-active-plans" : pending.length === 0 ? "all-handled" : "pending",
    total: money(pending.reduce((sum, plan) => sum.plus(plan.amount), new Prisma.Decimal(0))),
    items: pending.map((plan) => ({
      id: plan.id, name: plan.name, category: plan.category.name, subcategory: plan.subcategory?.name ?? null,
      localDate: `${month}-${String("dueDayOfMonth" in plan ? plan.dueDayOfMonth : plan.expectedDayOfMonth).padStart(2, "0")}`,
      status: plan.status, amount: money(plan.amount),
    })),
  };
}

export function serializeDashboardMonth(data: DashboardMonthData, requestedMonth: string | null, localDate: string) {
  const { forecast, plannedIncomeRealization: realization } = data;
  const { monthRelation, elapsedDays, remainingDays, daysInMonth } = forecast.monthContext;
  const pace = forecast.spendingPace;
  return {
    requestedMonth, month: data.month, currency: data.currency, localDate, monthRelation, elapsedDays, remainingDays, daysInMonth,
    actualIncome: money(data.incomeSum), actualExpense: money(data.expenseSum), netLeft: money(data.netLeft),
    cashflow: data.chartSeries.map((point) => ({ day: point.day, income: point.exactIncome, expense: point.exactExpense })),
    spending: data.exactSpendingByCategory.map((category) => ({
      id: category.categoryId || null, name: category.categoryName, amount: money(category.total), share: share(category.total, data.expenseSum),
      subcategories: category.subcategories.map((subcategory) => ({
        id: subcategory.subcategoryId, name: subcategory.subcategoryName,
        drillable: !subcategory.unavailable,
        amount: money(subcategory.total), share: share(subcategory.total, category.total),
      })),
    })),
    forecast: {
      incomeSoFar: money(forecast.incomeSoFar), expenseSoFar: money(forecast.expenseSoFar),
      pendingPlannedIncome: money(forecast.pendingPlannedIncome), projectedNet: money(forecast.projectedEndOfMonthNet),
      remainingSpend: money(forecast.forecastRemainingSpend), safeToSpend: money(forecast.safeToSpend),
      dailySafeSpend: money(forecast.dailySafeSpend), dailyDays: forecast.dailySafeSpendDays,
      weeklySafeSpend: money(forecast.weeklySafeSpend), weeklyDays: forecast.weeklySafeSpendDays,
      confidence: forecast.forecastConfidence, source: forecast.variableForecastSource,
      monthsUsed: forecast.variableForecastMonthsUsed,
    },
    pace: {
      direction: pace.direction, current: pace.currentDailyExpense.toFixed(4),
      usual: pace.direction === "unavailable" ? null : pace.historicalDailyExpense.toFixed(4),
      difference: pace.percentageDifference?.toFixed(1) ?? null,
      recordedExpenses: money(pace.variableExpenseSoFar), throughToday: pace.historicalExpenseToDate?.toString() ?? null,
      monthsUsed: pace.monthsUsed,
    },
    realization: {
      status: realization.status, actual: money(realization.actualReceivedAmount),
      planned: money(realization.totalPlannedAmount), percentage: realization.percentage?.toFixed(1) ?? null,
    },
    attention: data.attentionItems,
    plannedBills: pendingPlans(data.plannedBills, data.month),
    plannedIncome: pendingPlans(data.plannedIncomes, data.month),
    recent: data.recentTransactions.map(({ id, type, localDate, category, subcategory, amount, source }) =>
      ({ id, type, localDate, category: category.name, subcategory: subcategory?.name ?? null, amount: money(amount), source })),
  };
}

export const dashboardMonthGet = boundedFinancialGet(["month"], async (id, tx, account, query) => {
  const requested = query.get("month") ?? null;
  if (requested !== null && !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(requested)) {
    return apiError(id, "VALIDATION_FAILED", { fieldErrors: { month: ["Use a valid YYYY-MM month."] } });
  }
  const data = await loadDashboardMonthData(tx, requested ?? account.month, account.userId, account.localDate, account.currency, false);
  return apiData(id, serializeDashboardMonth(data, requested, account.localDate));
});

export const dashboardBalanceGet = boundedFinancialGet(
  ["balanceRange", "balanceMode", "balanceStart", "balanceEnd"],
  async (id, tx, account, query) => {
    const requested = Object.fromEntries(query);
    const data = await loadDashboardTotalBalanceData(tx, { userId: account.userId, referenceDate: account.localDate, searchParams: requested });
    const { selection, period, summary, earliestActivityMonth, latestCompletedMonth, validationError, emptyReason, hasActivityInPeriod } = data;
    return apiData(id, {
      currency: account.currency, localDate: account.localDate, requested, selection, period,
      earliestActivityMonth, latestCompletedMonth, validationError, emptyReason, hasActivityInPeriod,
      summary: summary ? {
        startingBalance: money(summary.startingBalance), netChange: money(summary.netChange), endingBalance: money(summary.endingBalance),
        points: summary.monthlyBalances.map(({ month, endingBalance }) => ({ month, amount: money(endingBalance) })),
      } : null,
    });
  },
);
