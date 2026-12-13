import "server-only";

import { Prisma } from "@/generated/prisma/client";

import {
  computeTotalBalanceSummary,
  findEarliestCompletedActivityMonth,
  getLatestCompletedMonth,
  resolveBalancePeriod,
  type BalancePeriod,
  type TotalBalanceSummary,
} from "@/lib/balance";
import { getMonthRange } from "@/lib/dates/month";
import {
  buildExactSpendingByCategory,
  toSpendingChartValues,
  type DashboardSpendingCategory,
} from "@/lib/dashboard/spending-by-category";
import {
  calculatePlannedIncomeRealization,
  type PlannedIncomeRealizationResult,
} from "@/lib/dashboard/planned-income-realization";
import {
  buildDashboardAttentionItems,
  type DashboardAttentionItem,
} from "@/lib/dashboard/attention";
import { db } from "@/lib/db";
import type { MobileParameter } from "@/lib/auth/mobile/mobile-transaction";
import { dashboardStatements } from "./dashboard-statements";
import {
  buildForecastMonthContext,
  computeForecastSummary,
  type ForecastMonthRelation,
  type ForecastSummary,
} from "@/lib/forecast";
import type { SearchParamsShape } from "@/lib/routes/search-params";
import {
  createBalanceRangeQuerySchema,
  type BalancePeriodMode,
  type BalanceRangePreset,
  type BalanceRangeQuery,
} from "@/lib/validators/balance-adjustment";

export type DashboardPlannedBillStatus =
  | "paid"
  | "skipped"
  | "upcoming"
  | "due-today"
  | "overdue"
  | "passed";

export type DashboardPlannedIncomeStatus =
  | "received"
  | "skipped"
  | "upcoming"
  | "due-today"
  | "overdue"
  | "passed";

export type {
  DashboardAttentionItem,
  DashboardAttentionItemTone,
  DashboardAttentionItemType,
} from "@/lib/dashboard/attention";

type DashboardPlannedBill = {
  id: string;
  name: string;
  amount: Prisma.Decimal;
  categoryId: string;
  subcategoryId: string | null;
  dueDayOfMonth: number;
  isActive: boolean;
  status: DashboardPlannedBillStatus;
  defaultPaymentLocalDate: string;
  occurrence: {
    id: string;
    status: "PAID" | "SKIPPED";
    paidAtLocalDate: string | null;
    transactionId: string | null;
    paymentSource: "GENERATED" | "LINKED" | null;
  } | null;
  category: {
    name: string;
    isArchived: boolean;
  };
  subcategory: {
    id: string;
    name: string;
  } | null;
  linkCandidates: DashboardPlannedBillLinkCandidate[];
};

type DashboardPlannedBillLinkCandidate = {
  id: string;
  localDate: string;
  amount: Prisma.Decimal;
  source: string | null;
  note: string | null;
  categoryId: string;
  subcategoryId: string | null;
  category: {
    name: string;
  };
  subcategory: {
    name: string;
  } | null;
};

type DashboardPlannedIncome = {
  id: string;
  name: string;
  amount: Prisma.Decimal;
  categoryId: string;
  subcategoryId: string | null;
  expectedDayOfMonth: number;
  isActive: boolean;
  status: DashboardPlannedIncomeStatus;
  defaultReceivedLocalDate: string;
  occurrence: {
    id: string;
    status: "RECEIVED" | "SKIPPED";
    receivedAtLocalDate: string | null;
    transactionId: string | null;
    paymentSource: "GENERATED" | "LINKED" | null;
  } | null;
  category: {
    name: string;
    isArchived: boolean;
  };
  subcategory: {
    id: string;
    name: string;
  } | null;
  linkCandidates: DashboardPlannedIncomeLinkCandidate[];
};

type DashboardPlannedIncomeLinkCandidate = {
  id: string;
  localDate: string;
  amount: Prisma.Decimal;
  source: string | null;
  note: string | null;
  categoryId: string;
  subcategoryId: string | null;
  category: {
    name: string;
  };
  subcategory: {
    name: string;
  } | null;
};

export type DashboardMonthData = {
  month: string;
  currency: string;
  incomeSum: Prisma.Decimal;
  expenseSum: Prisma.Decimal;
  netLeft: Prisma.Decimal;
  chartSeries: Array<{
    day: number;
    label: string;
    income: number;
    expense: number | null;
    exactIncome: string;
    exactExpense: string | null;
  }>;
  chartYAxisMax: number;
  spendingByCategory: DashboardSpendingCategory[];
  exactSpendingByCategory: ReturnType<typeof buildExactSpendingByCategory>;
  forecast: ForecastSummary;
  attentionItems: DashboardAttentionItem[];
  latestTransactionEntry: {
    createdAt: Date;
  } | null;
  plannedBills: DashboardPlannedBill[];
  plannedIncomes: DashboardPlannedIncome[];
  plannedIncomeRealization: PlannedIncomeRealizationResult;
  plannedIncomeSummary: {
    pendingTotal: Prisma.Decimal;
    receivedTotal: Prisma.Decimal;
    skippedCount: number;
    pendingCount: number;
    nextPendingIncome: {
      name: string;
      amount: Prisma.Decimal;
      expectedDayOfMonth: number;
      status: "upcoming" | "due-today" | "overdue";
    } | null;
  };
  recentTransactions: Array<{
    id: string;
    localDate: string;
    type: "INCOME" | "EXPENSE";
    amount: Prisma.Decimal;
    source: string | null;
    note: string | null;
    category: {
      name: string;
      type: "INCOME" | "EXPENSE";
    };
    subcategory: {
      name: string;
    } | null;
  }>;
};

export type DashboardBalanceQueryParams = {
  balanceRange: BalanceRangePreset;
  balanceMode?: BalancePeriodMode;
  balanceStart?: string;
  balanceEnd?: string;
};

export type DashboardTotalBalanceEmptyReason =
  | "NO_COMPLETED_HISTORY"
  | "NO_COMPLETED_PERIOD";

export type DashboardBalanceAdjustment = {
  id: string;
  revision: string;
  amount: string;
  effectiveMonth: string;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DashboardTotalBalanceData = {
  selection: BalanceRangeQuery;
  queryParams: DashboardBalanceQueryParams;
  adjustments: DashboardBalanceAdjustment[];
  period: BalancePeriod | null;
  summary: TotalBalanceSummary | null;
  earliestActivityMonth: string | null;
  latestCompletedMonth: string;
  validationError: string | null;
  emptyReason: DashboardTotalBalanceEmptyReason | null;
  hasActivityInPeriod: boolean;
};

export type DashboardData = {
  monthData: DashboardMonthData;
  totalBalance: DashboardTotalBalanceData;
};

function getPlannedBillStatus(
  monthRelation: ForecastMonthRelation,
  currentDayOfMonth: number | null,
  dueDayOfMonth: number,
  occurrenceStatus?: "PAID" | "SKIPPED" | null,
): DashboardPlannedBillStatus {
  if (occurrenceStatus === "PAID") {
    return "paid";
  }

  if (occurrenceStatus === "SKIPPED") {
    return "skipped";
  }

  if (monthRelation === "past") {
    return "passed";
  }

  if (monthRelation === "future") {
    return "upcoming";
  }

  if (dueDayOfMonth < (currentDayOfMonth ?? 1)) {
    return "overdue";
  }

  if (dueDayOfMonth === currentDayOfMonth) {
    return "due-today";
  }

  return "upcoming";
}

function getPlannedIncomeStatus(
  monthRelation: ForecastMonthRelation,
  currentDayOfMonth: number | null,
  expectedDayOfMonth: number,
  occurrenceStatus?: "RECEIVED" | "SKIPPED" | null,
): DashboardPlannedIncomeStatus {
  if (occurrenceStatus === "RECEIVED") {
    return "received";
  }

  if (occurrenceStatus === "SKIPPED") {
    return "skipped";
  }

  if (monthRelation === "past") {
    return "passed";
  }

  if (monthRelation === "future") {
    return "upcoming";
  }

  if (expectedDayOfMonth < (currentDayOfMonth ?? 1)) {
    return "overdue";
  }

  if (expectedDayOfMonth === currentDayOfMonth) {
    return "due-today";
  }

  return "upcoming";
}

function getDefaultPaymentLocalDate(params: {
  selectedMonth: string;
  monthRelation: ForecastMonthRelation;
  referenceDate: string;
  dueDayOfMonth: number;
}) {
  if (params.monthRelation === "current") {
    return params.referenceDate;
  }

  return `${params.selectedMonth}-${params.dueDayOfMonth
    .toString()
    .padStart(2, "0")}`;
}

function getDefaultReceivedLocalDate(params: {
  selectedMonth: string;
  monthRelation: ForecastMonthRelation;
  referenceDate: string;
  expectedDayOfMonth: number;
}) {
  if (params.monthRelation === "current") {
    return params.referenceDate;
  }

  return `${params.selectedMonth}-${params.expectedDayOfMonth
    .toString()
    .padStart(2, "0")}`;
}

function sumDashboardAmounts<T extends { amount: Prisma.Decimal }>(items: readonly T[]) {
  return items.reduce(
    (total, item) => total.plus(item.amount),
    new Prisma.Decimal(0),
  );
}

function buildPlannedIncomeSummary(plannedIncomes: DashboardPlannedIncome[]) {
  const pendingIncomes = plannedIncomes.filter(
    (
      plannedIncome,
    ): plannedIncome is DashboardPlannedIncome & {
      status: "upcoming" | "due-today" | "overdue";
    } =>
      plannedIncome.status === "upcoming" ||
      plannedIncome.status === "due-today" ||
      plannedIncome.status === "overdue",
  );
  const receivedIncomes = plannedIncomes.filter(
    (plannedIncome) => plannedIncome.status === "received",
  );
  const skippedIncomes = plannedIncomes.filter(
    (plannedIncome) => plannedIncome.status === "skipped",
  );

  const nextPendingIncome = pendingIncomes[0]
    ? {
        name: pendingIncomes[0].name,
        amount: pendingIncomes[0].amount,
        expectedDayOfMonth: pendingIncomes[0].expectedDayOfMonth,
        status: pendingIncomes[0].status,
      }
    : null;

  return {
    pendingTotal: sumDashboardAmounts(pendingIncomes),
    receivedTotal: sumDashboardAmounts(receivedIncomes),
    skippedCount: skippedIncomes.length,
    pendingCount: pendingIncomes.length,
    nextPendingIncome,
  };
}

function buildChartSeries(params: {
  monthContext: ForecastSummary["monthContext"];
  incomeSum: Prisma.Decimal;
  transactions: Array<{
    type: "INCOME" | "EXPENSE";
    amount: Prisma.Decimal;
    localDate: string;
  }>;
}) {
  const { monthContext, incomeSum, transactions } = params;

  if (monthContext.monthRelation === "future") {
    return {
      chartSeries: Array.from({ length: monthContext.daysInMonth }, (_, index) => ({
        day: index + 1,
        label: String(index + 1),
        income: 0,
        expense: 0,
        exactIncome: "0.00",
        exactExpense: "0.00",
      })),
      chartYAxisMax: 1,
    };
  }

  const incomeByDay = Array.from(
    { length: monthContext.daysInMonth },
    () => new Prisma.Decimal(0),
  );
  const expenseByDay = Array.from(
    { length: monthContext.daysInMonth },
    () => new Prisma.Decimal(0),
  );

  for (const transaction of transactions) {
    const dayIndex = Number(transaction.localDate.slice(8, 10)) - 1;

    if (dayIndex < 0 || dayIndex >= monthContext.daysInMonth) {
      continue;
    }

    if (transaction.type === "INCOME") {
      incomeByDay[dayIndex] = incomeByDay[dayIndex].plus(transaction.amount);
      continue;
    }

    expenseByDay[dayIndex] = expenseByDay[dayIndex].plus(transaction.amount);
  }

  let cumulativeIncome = new Prisma.Decimal(0);
  let cumulativeExpense = new Prisma.Decimal(0);
  const expenseStopDay =
    monthContext.monthRelation === "current"
      ? (monthContext.currentDayOfMonth ?? 0)
      : monthContext.daysInMonth;

  const chartSeries = Array.from({ length: monthContext.daysInMonth }, (_, index) => {
    const day = index + 1;

    cumulativeIncome = cumulativeIncome.plus(incomeByDay[index]);

    const shouldIncludeExpense = day <= expenseStopDay;

    if (shouldIncludeExpense) {
      cumulativeExpense = cumulativeExpense.plus(expenseByDay[index]);
    }

    return {
      day,
      label: String(day),
      income: Number(cumulativeIncome.toString()),
      expense: shouldIncludeExpense ? cumulativeExpense.toNumber() : null,
      exactIncome: cumulativeIncome.toFixed(2),
      exactExpense: shouldIncludeExpense ? cumulativeExpense.toFixed(2) : null,
    };
  });

  const maxExpenseValue = chartSeries.reduce((maxValue, point) => {
    const expenseValue = point.expense ?? 0;
    return Math.max(maxValue, expenseValue);
  }, 0);
  const incomeCeiling = Number(incomeSum.mul(new Prisma.Decimal(1.1)).toString());

  return {
    chartSeries,
    chartYAxisMax: Math.max(1, incomeCeiling, maxExpenseValue),
  };
}

function getBalanceQueryParams(
  selection: BalanceRangeQuery,
): DashboardBalanceQueryParams {
  if (selection.balanceRange !== "custom") {
    return { balanceRange: selection.balanceRange };
  }

  return {
    balanceRange: selection.balanceRange,
    balanceMode: selection.balanceMode,
    balanceStart: selection.balanceStart,
    balanceEnd: selection.balanceEnd,
  };
}

type DashboardStatement = keyof typeof dashboardStatements;
export type DashboardReader = {
  query<Row extends object>(statement: DashboardStatement, values: readonly MobileParameter[]): Promise<{ rows: Row[] }>;
};

export const webDashboardReader: DashboardReader = {
  async query<Row extends object>(statement: DashboardStatement, values: readonly MobileParameter[]) {
    return { rows: await db.$queryRawUnsafe<Row[]>(dashboardStatements[statement][1], ...values) };
  },
};

export async function loadDashboardTotalBalanceData(reader: DashboardReader, params: {
  userId: string;
  referenceDate: string;
  searchParams: SearchParamsShape;
}): Promise<DashboardTotalBalanceData> {
  const rangeSchema = createBalanceRangeQuerySchema(params.referenceDate);
  const parsedRange = rangeSchema.safeParse(params.searchParams);
  const selection = parsedRange.success ? parsedRange.data : rangeSchema.parse({});
  const validationError = parsedRange.success
    ? null
    : (parsedRange.error.issues[0]?.message ?? "Invalid Total Balance period.");
  const latestCompletedMonth = getLatestCompletedMonth(params.referenceDate);

  const { rows } = await reader.query<{ month: string; type: "INCOME" | "EXPENSE" | "ADJUSTMENT"; amount: string }>(
    "dashboardBalanceSnapshot", [params.userId, `${params.referenceDate.slice(0, 7)}-01`],
  );
  const transactions = rows.flatMap(({ month, type, amount }) =>
    type === "ADJUSTMENT" ? [] : [{ localDate: `${month}-01`, type, amount: new Prisma.Decimal(amount) }]);
  const adjustments = rows.flatMap(({ month, type, amount }) =>
    type === "ADJUSTMENT" ? [{ effectiveMonth: month, amount: new Prisma.Decimal(amount) }] : []);
  const earliestActivityMonth = findEarliestCompletedActivityMonth({
    referenceDate: params.referenceDate, transactions, adjustments,
  });
  const period = resolveBalancePeriod({ selection, referenceDate: params.referenceDate, earliestActivityMonth });
  const baseResult = {
    selection, queryParams: getBalanceQueryParams(selection), adjustments: [],
    period, earliestActivityMonth, latestCompletedMonth, validationError,
    hasActivityInPeriod: !!period && rows.some(({ month }) => month >= period.startMonth && month <= period.endMonth),
  };
  if (!earliestActivityMonth) return { ...baseResult, summary: null, emptyReason: "NO_COMPLETED_HISTORY" };
  if (!period) return { ...baseResult, summary: null, emptyReason: "NO_COMPLETED_PERIOD" };
  return {
    ...baseResult, summary: computeTotalBalanceSummary({ period, transactions, adjustments }), emptyReason: null,
  };
}

type ActualRow = {
  type: "INCOME" | "EXPENSE";
  localDate: string;
  amount: string;
  categoryId: string;
  subcategoryId: string | null;
  category: { name: string; type: "INCOME" | "EXPENSE" };
  subcategory: { name: string } | null;
  subcategoryUnavailable: boolean;
};
type TransactionRow = ActualRow & { id: string; source: string | null; note: string | null };
type PlanRow<T extends DashboardPlannedBill | DashboardPlannedIncome> =
  Omit<T, "status" | "amount" | "linkCandidates" | "occurrence"> & {
    amount: string;
    occurrence: (NonNullable<T["occurrence"]> & { transactionAmount: string | null }) | null;
  };
type MonthSnapshot = {
  actuals: ActualRow[];
  historical: Pick<ActualRow, "type" | "localDate" | "categoryId" | "amount">[];
  recent: TransactionRow[];
  candidates: TransactionRow[];
  bills: Omit<PlanRow<DashboardPlannedBill>, "defaultPaymentLocalDate">[];
  incomes: Omit<PlanRow<DashboardPlannedIncome>, "defaultReceivedLocalDate">[];
  latestTransactionAt: string | null;
};

function withDecimalAmount<T extends { amount: string }>(row: T) {
  return { ...row, amount: new Prisma.Decimal(row.amount) };
}

export async function loadDashboardMonthData(
  reader: DashboardReader,
  month: string,
  userId: string,
  referenceDate: string,
  currency: string,
  includeLinkCandidates: boolean,
): Promise<DashboardMonthData> {
  const context = buildForecastMonthContext({ selectedMonth: month, referenceDate });
  const historyStart = getMonthRange(context.trailingFullMonths[0] ?? month).start;
  const { rows: [snapshot] } = await reader.query<MonthSnapshot>("dashboardMonthSnapshot", [
    userId, month, context.start, `${month}-${context.daysInMonth}`, historyStart, String(includeLinkCandidates),
  ]);

  const monthlyChartTransactions = snapshot.actuals.map(withDecimalAmount);
  const forecastTransactions = [...snapshot.historical.map(withDecimalAmount), ...monthlyChartTransactions];
  const recentTransactions = snapshot.recent.map(withDecimalAmount);
  const plannedBills = snapshot.bills.map(withDecimalAmount);
  const plannedIncomes = snapshot.incomes.map(withDecimalAmount);
  const candidateTransactions = snapshot.candidates.map(withDecimalAmount);
  const linkCandidateTransactions = candidateTransactions.filter((row) => row.type === "EXPENSE");
  const plannedIncomeLinkCandidateTransactions = candidateTransactions.filter((row) => row.type === "INCOME");
  const latestTransactionEntry = snapshot.latestTransactionAt ? { createdAt: new Date(snapshot.latestTransactionAt) } : null;
  const incomeSum = sumDashboardAmounts(monthlyChartTransactions.filter((row) => row.type === "INCOME"));
  const expenseSum = sumDashboardAmounts(monthlyChartTransactions.filter((row) => row.type === "EXPENSE"));
  const forecastPlannedBills = plannedBills.map((plannedBill) => ({
    amount: plannedBill.amount,
    dueDayOfMonth: plannedBill.dueDayOfMonth,
    categoryId: plannedBill.categoryId,
    isActive: plannedBill.isActive,
    occurrenceStatus: plannedBill.occurrence?.status ?? null,
  }));
  const forecastPlannedIncomes = plannedIncomes.map((plannedIncome) => ({
    amount: plannedIncome.amount,
    expectedDayOfMonth: plannedIncome.expectedDayOfMonth,
    categoryId: plannedIncome.categoryId,
    isActive: plannedIncome.isActive,
    occurrenceStatus: plannedIncome.occurrence?.status ?? null,
  }));
  const forecast = computeForecastSummary({
    selectedMonth: month,
    referenceDate,
    transactions: forecastTransactions,
    plannedBills: forecastPlannedBills,
    plannedIncomes: forecastPlannedIncomes,
  });
  const { chartSeries, chartYAxisMax } = buildChartSeries({
    monthContext: forecast.monthContext,
    incomeSum,
    transactions: monthlyChartTransactions,
  });
  const exactSpendingByCategory = buildExactSpendingByCategory(monthlyChartTransactions);
  const getLinkCandidatesForPlannedBill = (plannedBill: {
    amount: Prisma.Decimal;
    categoryId: string;
    subcategoryId: string | null;
  }) =>
    [...linkCandidateTransactions].sort((left, right) => {
      const leftSameCategory = left.categoryId === plannedBill.categoryId ? 1 : 0;
      const rightSameCategory = right.categoryId === plannedBill.categoryId ? 1 : 0;

      if (leftSameCategory !== rightSameCategory) {
        return rightSameCategory - leftSameCategory;
      }

      const leftSameSubcategory =
        plannedBill.subcategoryId && left.subcategoryId === plannedBill.subcategoryId ? 1 : 0;
      const rightSameSubcategory =
        plannedBill.subcategoryId && right.subcategoryId === plannedBill.subcategoryId ? 1 : 0;

      if (leftSameSubcategory !== rightSameSubcategory) {
        return rightSameSubcategory - leftSameSubcategory;
      }

      const leftSameAmount = left.amount.eq(plannedBill.amount) ? 1 : 0;
      const rightSameAmount = right.amount.eq(plannedBill.amount) ? 1 : 0;

      if (leftSameAmount !== rightSameAmount) {
        return rightSameAmount - leftSameAmount;
      }

      return right.localDate.localeCompare(left.localDate);
    });
  const getLinkCandidatesForPlannedIncome = (plannedIncome: {
    amount: Prisma.Decimal;
    categoryId: string;
    subcategoryId: string | null;
  }) =>
    [...plannedIncomeLinkCandidateTransactions].sort((left, right) => {
      const leftSameCategory = left.categoryId === plannedIncome.categoryId ? 1 : 0;
      const rightSameCategory = right.categoryId === plannedIncome.categoryId ? 1 : 0;

      if (leftSameCategory !== rightSameCategory) {
        return rightSameCategory - leftSameCategory;
      }

      const leftSameSubcategory =
        plannedIncome.subcategoryId && left.subcategoryId === plannedIncome.subcategoryId ? 1 : 0;
      const rightSameSubcategory =
        plannedIncome.subcategoryId && right.subcategoryId === plannedIncome.subcategoryId ? 1 : 0;

      if (leftSameSubcategory !== rightSameSubcategory) {
        return rightSameSubcategory - leftSameSubcategory;
      }

      const leftSameAmount = left.amount.eq(plannedIncome.amount) ? 1 : 0;
      const rightSameAmount = right.amount.eq(plannedIncome.amount) ? 1 : 0;

      if (leftSameAmount !== rightSameAmount) {
        return rightSameAmount - leftSameAmount;
      }

      return right.localDate.localeCompare(left.localDate);
    });
  const dashboardPlannedBills = plannedBills.map((plannedBill) => ({
    id: plannedBill.id,
    name: plannedBill.name,
    amount: plannedBill.amount,
    categoryId: plannedBill.categoryId,
    subcategoryId: plannedBill.subcategoryId,
    dueDayOfMonth: plannedBill.dueDayOfMonth,
    isActive: plannedBill.isActive,
    status: getPlannedBillStatus(
      forecast.monthContext.monthRelation,
      forecast.monthContext.currentDayOfMonth,
      plannedBill.dueDayOfMonth,
      plannedBill.occurrence?.status ?? null,
    ),
    defaultPaymentLocalDate: getDefaultPaymentLocalDate({
      selectedMonth: month,
      monthRelation: forecast.monthContext.monthRelation,
      referenceDate,
      dueDayOfMonth: plannedBill.dueDayOfMonth,
    }),
    occurrence: plannedBill.occurrence
      ? {
          id: plannedBill.occurrence.id,
          status: plannedBill.occurrence.status,
          paidAtLocalDate: plannedBill.occurrence.paidAtLocalDate,
          transactionId: plannedBill.occurrence.transactionId,
          paymentSource: plannedBill.occurrence.paymentSource,
        }
      : null,
    category: {
      name: plannedBill.category.name,
      isArchived: plannedBill.category.isArchived,
    },
    subcategory: plannedBill.subcategory,
    linkCandidates: getLinkCandidatesForPlannedBill(plannedBill),
  }));
  const dashboardPlannedIncomes = plannedIncomes.map((plannedIncome) => ({
    id: plannedIncome.id,
    name: plannedIncome.name,
    amount: plannedIncome.amount,
    categoryId: plannedIncome.categoryId,
    subcategoryId: plannedIncome.subcategoryId,
    expectedDayOfMonth: plannedIncome.expectedDayOfMonth,
    isActive: plannedIncome.isActive,
    status: getPlannedIncomeStatus(
      forecast.monthContext.monthRelation,
      forecast.monthContext.currentDayOfMonth,
      plannedIncome.expectedDayOfMonth,
      plannedIncome.occurrence?.status ?? null,
    ),
    defaultReceivedLocalDate: getDefaultReceivedLocalDate({
      selectedMonth: month,
      monthRelation: forecast.monthContext.monthRelation,
      referenceDate,
      expectedDayOfMonth: plannedIncome.expectedDayOfMonth,
    }),
    occurrence: plannedIncome.occurrence
      ? {
          id: plannedIncome.occurrence.id,
          status: plannedIncome.occurrence.status,
          receivedAtLocalDate: plannedIncome.occurrence.receivedAtLocalDate,
          transactionId: plannedIncome.occurrence.transactionId,
          paymentSource: plannedIncome.occurrence.paymentSource,
        }
      : null,
    category: {
      name: plannedIncome.category.name,
      isArchived: plannedIncome.category.isArchived,
    },
    subcategory: plannedIncome.subcategory,
    linkCandidates: getLinkCandidatesForPlannedIncome(plannedIncome),
  }));
  const plannedIncomeSummary = buildPlannedIncomeSummary(dashboardPlannedIncomes);
  const plannedIncomeRealization = calculatePlannedIncomeRealization({
    monthRelation: forecast.monthContext.monthRelation,
    plannedIncomes: plannedIncomes.map((plannedIncome) => ({
      plannedAmount: plannedIncome.amount,
      isActive: plannedIncome.isActive,
      occurrenceStatus: plannedIncome.occurrence?.status ?? null,
      receivedTransactionAmount:
        plannedIncome.occurrence?.transactionAmount ? new Prisma.Decimal(plannedIncome.occurrence.transactionAmount) : null,
    })),
  });

  return {
    month,
    currency,
    incomeSum,
    expenseSum,
    netLeft: incomeSum.minus(expenseSum),
    chartSeries,
    chartYAxisMax,
    spendingByCategory: includeLinkCandidates ? toSpendingChartValues(exactSpendingByCategory, true) : [],
    exactSpendingByCategory,
    forecast,
    attentionItems: buildDashboardAttentionItems({
      currency,
      forecast,
      plannedBills: dashboardPlannedBills,
      plannedIncomes: dashboardPlannedIncomes,
      latestTransactionEntry,
      moneyDigits: includeLinkCandidates ? undefined : 2,
    }),
    latestTransactionEntry,
    plannedBills: dashboardPlannedBills,
    plannedIncomes: dashboardPlannedIncomes,
    plannedIncomeRealization,
    plannedIncomeSummary,
    recentTransactions: recentTransactions.map((transaction) => ({
      id: transaction.id,
      localDate: transaction.localDate,
      type: transaction.type,
      amount: transaction.amount,
      source: transaction.source,
      note: transaction.note,
      category: {
        name: transaction.category.name,
        type: transaction.category.type,
      },
      subcategory: transaction.subcategory
        ? {
            name: transaction.subcategory.name,
          }
        : null,
    })),
  };
}
