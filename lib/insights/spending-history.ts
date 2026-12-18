import { Prisma } from "@/generated/prisma/client";

import { listInclusiveMonths, shiftMonthKey } from "@/lib/balance/months";

export type InsightsPeriod = 3 | 6 | 12;

export type SpendingInsightTransaction = {
  type: "INCOME" | "EXPENSE";
  amount: Prisma.Decimal;
  localDate: string;
  categoryId: string;
};

export type SpendingInsightMonth = {
  month: string;
  categorySpending: string;
  totalExpenses: string;
  actualNet: string;
  isCurrentMonth: boolean;
};

export type SpendingInsight = {
  months: SpendingInsightMonth[];
  typicalSpending: string | null;
  currentMonthSpending: string;
  differenceFromTypical: string | null;
  completedMonthCount: number;
  hasLimitedHistory: boolean;
  hasCategorySpending: boolean;
};

export type SpendingCompositionCategory = {
  categoryId: string;
  categoryName: string;
  isArchived: boolean;
  total: string;
  sharePercent: number;
};

export type SpendingCompositionInsight = {
  totalExpenses: string;
  categories: SpendingCompositionCategory[];
};

export type SpendingCompositionCategorySource = {
  id: string;
  name: string;
  isArchived: boolean;
};

export type SpendingChangeWindow = 1 | 3 | 6;

export type SpendingChangeCategory = {
  categoryId: string;
  categoryName: string;
  isArchived: boolean;
  previousMonthlyAverage: string;
  recentMonthlyAverage: string;
  change: string;
  contributionPercent: number | null;
};

export type SpendingChangeInsight = {
  availableWindows: SpendingChangeWindow[];
  window: SpendingChangeWindow | null;
  availableTargetMonths: string[];
  selectedTargetMonth: string | null;
  previousStartMonth: string | null;
  previousEndMonth: string | null;
  recentStartMonth: string | null;
  recentEndMonth: string | null;
  previousMonthlyAverage: string | null;
  recentMonthlyAverage: string | null;
  averageMonthlyChange: string | null;
  categories: SpendingChangeCategory[];
  hasExpenseActivity: boolean;
};

type ExactSpendingChangeInsight = Omit<SpendingChangeInsight, "categories"> & {
  categories: (Omit<SpendingChangeCategory, "contributionPercent"> & { contributionPercent: string | null })[];
};

export type MonthlyResultMonth = {
  month: string;
  totalIncome: string;
  totalExpenses: string;
  result: string;
  isCurrentMonth: boolean;
};

export type MonthlyResultInsight = {
  months: MonthlyResultMonth[];
  typicalMonthlyResult: string | null;
  breakEvenGap: string | null;
  positiveMonthCount: number;
  negativeMonthCount: number;
  breakEvenMonthCount: number;
  completedMonthCount: number;
  hasLimitedHistory: boolean;
};

export type ConsistencyVariationLevel =
  | "LOW"
  | "MODERATE"
  | "HIGH"
  | "INTERMITTENT"
  | "NO_ACTIVITY";

export type IncomeSpendingConsistencyMetric = {
  typical: string;
  minimum: string;
  maximum: string;
  lowerQuartile: string;
  upperQuartile: string;
  variationPercent: string | null;
  variationLevel: ConsistencyVariationLevel;
};

export type NegativeResultContext = {
  totalMonthCount: number;
  belowTypicalIncomeOnlyCount: number;
  aboveTypicalSpendingOnlyCount: number;
  bothCount: number;
  neitherCount: number;
};

export type IncomeSpendingConsistencyInsight = {
  completedMonthCount: number;
  hasSufficientHistory: boolean;
  income: IncomeSpendingConsistencyMetric | null;
  expenses: IncomeSpendingConsistencyMetric | null;
  negativeResults: NegativeResultContext | null;
};

type DecimalMonth = {
  month: string;
  categorySpending: Prisma.Decimal;
  totalIncome: Prisma.Decimal;
  totalExpenses: Prisma.Decimal;
};

function moneyString(value: Prisma.Decimal) {
  return value.toDecimalPlaces(2).toFixed(2);
}

function preciseMoneyString(value: Prisma.Decimal) {
  return value.decimalPlaces() <= 2 ? value.toFixed(2) : value.toString();
}

function exactContribution(change: Prisma.Decimal, total: Prisma.Decimal) {
  if (total.isZero()) return null;
  const rounded = change.dividedBy(total).times(100).toDecimalPlaces(1);
  return rounded.isZero() ? "0.0" : rounded.toFixed(1);
}

function quartile(values: Prisma.Decimal[], quartileNumber: 1 | 3) {
  if (values.length === 0) {
    return null;
  }

  const ordered = [...values].sort((left, right) => left.comparedTo(right));
  const scaledIndex = (ordered.length - 1) * quartileNumber;
  const lowerIndex = Math.floor(scaledIndex / 4);
  const remainder = scaledIndex % 4;
  const lower = ordered[lowerIndex];
  const upper = ordered[Math.ceil(scaledIndex / 4)];

  if (!lower || !upper) {
    return null;
  }

  if (remainder === 0) {
    return lower;
  }

  return lower.plus(upper.minus(lower).times(remainder).dividedBy(4));
}

function buildConsistencyMetric(
  values: Prisma.Decimal[],
): IncomeSpendingConsistencyMetric | null {
  if (values.length === 0) {
    return null;
  }

  const ordered = [...values].sort((left, right) => left.comparedTo(right));
  const typical = median(ordered);
  const lowerQuartile = quartile(ordered, 1);
  const upperQuartile = quartile(ordered, 3);
  const minimum = ordered[0];
  const maximum = ordered.at(-1);

  if (!typical || !lowerQuartile || !upperQuartile || !minimum || !maximum) {
    return null;
  }

  const quartileSum = lowerQuartile.plus(upperQuartile);
  const variationPercent = quartileSum.eq(0)
    ? null
    : upperQuartile
        .minus(lowerQuartile)
        .dividedBy(quartileSum)
        .times(100);
  const variationLevel: ConsistencyVariationLevel = maximum.eq(0)
    ? "NO_ACTIVITY"
    : variationPercent === null
      ? "INTERMITTENT"
      : variationPercent.lte(10)
        ? "LOW"
        : variationPercent.lte(25)
          ? "MODERATE"
          : "HIGH";

  return {
    typical: preciseMoneyString(typical),
    minimum: preciseMoneyString(minimum),
    maximum: preciseMoneyString(maximum),
    lowerQuartile: preciseMoneyString(lowerQuartile),
    upperQuartile: preciseMoneyString(upperQuartile),
    variationPercent: variationPercent?.toString() ?? null,
    variationLevel,
  };
}

function median(values: Prisma.Decimal[]) {
  if (values.length === 0) {
    return null;
  }

  const ordered = [...values].sort((left, right) => left.comparedTo(right));
  const midpoint = Math.floor(ordered.length / 2);

  if (ordered.length % 2 === 1) {
    return ordered[midpoint] ?? null;
  }

  const lower = ordered[midpoint - 1];
  const upper = ordered[midpoint];

  if (!lower || !upper) {
    return null;
  }

  return lower.plus(upper).dividedBy(2);
}

export function buildSpendingCompositionInsight(params: {
  transactions: SpendingInsightTransaction[];
  categories: SpendingCompositionCategorySource[];
  currentMonth: string;
  period: InsightsPeriod;
}): SpendingCompositionInsight {
  const rangeStart = shiftMonthKey(params.currentMonth, -params.period);
  const categoryById = new Map(
    params.categories.map((category) => [category.id, category]),
  );
  const totalsByCategory = new Map<string, Prisma.Decimal>();

  for (const transaction of params.transactions) {
    const month = transaction.localDate.slice(0, 7);

    if (
      transaction.type !== "EXPENSE" ||
      month < rangeStart ||
      month >= params.currentMonth ||
      !categoryById.has(transaction.categoryId)
    ) {
      continue;
    }

    const currentTotal =
      totalsByCategory.get(transaction.categoryId) ?? new Prisma.Decimal(0);
    totalsByCategory.set(
      transaction.categoryId,
      currentTotal.plus(transaction.amount),
    );
  }

  const totalExpenses = Array.from(totalsByCategory.values()).reduce(
    (total, categoryTotal) => total.plus(categoryTotal),
    new Prisma.Decimal(0),
  );
  const categories = Array.from(totalsByCategory.entries())
    .map(([categoryId, total]) => {
      const category = categoryById.get(categoryId);

      if (!category) {
        return null;
      }

      return {
        categoryId,
        categoryName: category.name,
        isArchived: category.isArchived,
        total,
      };
    })
    .filter((category) => category !== null)
    .sort((left, right) => {
      const amountComparison = right.total.comparedTo(left.total);

      return amountComparison === 0
        ? left.categoryName.localeCompare(right.categoryName)
        : amountComparison;
    })
    .map((category) => ({
      categoryId: category.categoryId,
      categoryName: category.categoryName,
      isArchived: category.isArchived,
      total: moneyString(category.total),
      sharePercent: totalExpenses.gt(0)
        ? Number(
            category.total
              .dividedBy(totalExpenses)
              .times(100)
              .toDecimalPlaces(1)
              .toString(),
          )
        : 0,
    }));

  return {
    totalExpenses: moneyString(totalExpenses),
    categories,
  };
}

export function buildExactSpendingChangeInsight(params: {
  transactions: SpendingInsightTransaction[];
  categories: SpendingCompositionCategorySource[];
  firstActivityMonth: string | null;
  currentMonth: string;
  requestedWindow?: string | number;
  requestedTargetMonth?: string;
}): ExactSpendingChangeInsight {
  const supportedWindows: SpendingChangeWindow[] = [1, 3, 6];
  const firstActivityMonth =
    params.firstActivityMonth && params.firstActivityMonth < params.currentMonth
      ? params.firstActivityMonth
      : null;
  const latestCompletedMonth = shiftMonthKey(params.currentMonth, -1);
  const earliestQueriedTargetMonth = shiftMonthKey(params.currentMonth, -11);
  const earliestActivityTargetMonth = firstActivityMonth
    ? shiftMonthKey(firstActivityMonth, 1)
    : null;
  const firstAvailableTargetMonth = earliestActivityTargetMonth
    ? earliestActivityTargetMonth > earliestQueriedTargetMonth
      ? earliestActivityTargetMonth
      : earliestQueriedTargetMonth
    : null;
  const availableTargetMonths =
    firstAvailableTargetMonth &&
    firstAvailableTargetMonth <= latestCompletedMonth
      ? listInclusiveMonths(
          firstAvailableTargetMonth,
          latestCompletedMonth,
        ).reverse()
      : [];
  const availableWindows = firstActivityMonth
    ? supportedWindows.filter(
        (window) =>
          shiftMonthKey(params.currentMonth, -(window * 2)) >=
          firstActivityMonth,
      )
    : [];
  const requestedWindow = Number(params.requestedWindow);
  const selectedWindow = availableWindows.includes(
    requestedWindow as SpendingChangeWindow,
  )
    ? (requestedWindow as SpendingChangeWindow)
    : availableWindows.includes(3)
      ? 3
      : availableWindows.includes(1)
        ? 1
        : null;

  if (!selectedWindow) {
    return {
      availableWindows,
      window: null,
      availableTargetMonths,
      selectedTargetMonth: null,
      previousStartMonth: null,
      previousEndMonth: null,
      recentStartMonth: null,
      recentEndMonth: null,
      previousMonthlyAverage: null,
      recentMonthlyAverage: null,
      averageMonthlyChange: null,
      categories: [],
      hasExpenseActivity: false,
    };
  }

  const selectedTargetMonth =
    selectedWindow === 1
      ? params.requestedTargetMonth &&
        availableTargetMonths.includes(params.requestedTargetMonth)
        ? params.requestedTargetMonth
        : (availableTargetMonths[0] ?? null)
      : null;
  const recentEndMonth =
    selectedWindow === 1 && selectedTargetMonth
      ? selectedTargetMonth
      : latestCompletedMonth;
  const recentStartMonth = shiftMonthKey(
    recentEndMonth,
    -(selectedWindow - 1),
  );
  const previousEndMonth = shiftMonthKey(recentStartMonth, -1);
  const previousStartMonth = shiftMonthKey(
    previousEndMonth,
    -(selectedWindow - 1),
  );
  const categoryById = new Map(
    params.categories.map((category) => [category.id, category]),
  );
  const previousTotals = new Map<string, Prisma.Decimal>();
  const recentTotals = new Map<string, Prisma.Decimal>();

  for (const transaction of params.transactions) {
    if (
      transaction.type !== "EXPENSE" ||
      !categoryById.has(transaction.categoryId)
    ) {
      continue;
    }

    const month = transaction.localDate.slice(0, 7);
    const totals =
      month >= previousStartMonth && month <= previousEndMonth
        ? previousTotals
        : month >= recentStartMonth && month <= recentEndMonth
          ? recentTotals
          : null;

    if (!totals) {
      continue;
    }

    const currentTotal =
      totals.get(transaction.categoryId) ?? new Prisma.Decimal(0);
    totals.set(transaction.categoryId, currentTotal.plus(transaction.amount));
  }

  const previousPeriodExpenses = Array.from(previousTotals.values()).reduce(
    (total, categoryTotal) => total.plus(categoryTotal),
    new Prisma.Decimal(0),
  );
  const recentPeriodExpenses = Array.from(recentTotals.values()).reduce(
    (total, categoryTotal) => total.plus(categoryTotal),
    new Prisma.Decimal(0),
  );
  const windowDivisor = new Prisma.Decimal(selectedWindow);
  const previousMonthlyAverage = previousPeriodExpenses.dividedBy(windowDivisor);
  const recentMonthlyAverage = recentPeriodExpenses.dividedBy(windowDivisor);
  // Subtract exact period totals before division to retain small changes.
  const averageMonthlyChange = recentPeriodExpenses
    .minus(previousPeriodExpenses)
    .dividedBy(windowDivisor);
  const changedCategoryIds = new Set([
    ...previousTotals.keys(),
    ...recentTotals.keys(),
  ]);
  const categories = Array.from(changedCategoryIds)
    .map((categoryId) => {
      const category = categoryById.get(categoryId);

      if (!category) {
        return null;
      }

      const previousCategoryExpenses =
        previousTotals.get(categoryId) ?? new Prisma.Decimal(0);
      const recentCategoryExpenses =
        recentTotals.get(categoryId) ?? new Prisma.Decimal(0);
      const previousMonthlyAverage =
        previousCategoryExpenses.dividedBy(windowDivisor);
      const recentMonthlyAverage = recentCategoryExpenses.dividedBy(windowDivisor);
      const change = recentCategoryExpenses
        .minus(previousCategoryExpenses)
        .dividedBy(windowDivisor);

      if (change.eq(0)) {
        return null;
      }

      return {
        categoryId,
        categoryName: category.name,
        isArchived: category.isArchived,
        previousMonthlyAverage,
        recentMonthlyAverage,
        change,
      };
    })
    .filter((category) => category !== null)
    .sort((left, right) => {
      const amountComparison = right.change
        .abs()
        .comparedTo(left.change.abs());

      return amountComparison === 0
        ? left.categoryName.localeCompare(right.categoryName)
        : amountComparison;
    })
    .map((category) => ({
      categoryId: category.categoryId,
      categoryName: category.categoryName,
      isArchived: category.isArchived,
      previousMonthlyAverage: preciseMoneyString(
        category.previousMonthlyAverage,
      ),
      recentMonthlyAverage: preciseMoneyString(category.recentMonthlyAverage),
      change: preciseMoneyString(category.change),
      contributionPercent: exactContribution(category.change, averageMonthlyChange),
    }));

  return {
    availableWindows,
    window: selectedWindow,
    availableTargetMonths,
    selectedTargetMonth,
    previousStartMonth,
    previousEndMonth,
    recentStartMonth,
    recentEndMonth,
    previousMonthlyAverage: preciseMoneyString(previousMonthlyAverage),
    recentMonthlyAverage: preciseMoneyString(recentMonthlyAverage),
    averageMonthlyChange: preciseMoneyString(averageMonthlyChange),
    categories,
    hasExpenseActivity:
      previousPeriodExpenses.gt(0) || recentPeriodExpenses.gt(0),
  };
}

export function spendingChangeForWeb(insight: ExactSpendingChangeInsight): SpendingChangeInsight {
  return {
    ...insight,
    categories: insight.categories.map((row) => ({
      ...row,
      contributionPercent: row.contributionPercent === null ? null : Number(row.contributionPercent),
    })),
  };
}

export function buildSpendingChangeInsight(params: Parameters<typeof buildExactSpendingChangeInsight>[0]) {
  return spendingChangeForWeb(buildExactSpendingChangeInsight(params));
}

export function buildMonthlyResultInsight(params: {
  transactions: SpendingInsightTransaction[];
  firstActivityMonth: string | null;
  currentMonth: string;
  period: InsightsPeriod;
}): MonthlyResultInsight {
  const rangeStart = shiftMonthKey(params.currentMonth, -params.period);
  const firstActivityMonth =
    params.firstActivityMonth && params.firstActivityMonth <= params.currentMonth
      ? params.firstActivityMonth
      : null;

  if (!firstActivityMonth) {
    return {
      months: [],
      typicalMonthlyResult: null,
      breakEvenGap: null,
      positiveMonthCount: 0,
      negativeMonthCount: 0,
      breakEvenMonthCount: 0,
      completedMonthCount: 0,
      hasLimitedHistory: true,
    };
  }

  const activityStartMonth =
    firstActivityMonth > rangeStart ? firstActivityMonth : rangeStart;
  const monthKeys = listInclusiveMonths(activityStartMonth, params.currentMonth);
  const monthMap = new Map<string, DecimalMonth>(
    monthKeys.map((month) => [
      month,
      {
        month,
        categorySpending: new Prisma.Decimal(0),
        totalIncome: new Prisma.Decimal(0),
        totalExpenses: new Prisma.Decimal(0),
      },
    ]),
  );

  for (const transaction of params.transactions) {
    const month = transaction.localDate.slice(0, 7);
    const bucket = monthMap.get(month);

    if (!bucket) {
      continue;
    }

    if (transaction.type === "INCOME") {
      bucket.totalIncome = bucket.totalIncome.plus(transaction.amount);
    } else {
      bucket.totalExpenses = bucket.totalExpenses.plus(transaction.amount);
    }
  }

  const decimalMonths = Array.from(monthMap.values());
  const completedMonths = decimalMonths.filter(
    (month) => month.month < params.currentMonth,
  );
  const completedResults = completedMonths.map((month) =>
    month.totalIncome.minus(month.totalExpenses),
  );
  const typicalMonthlyResult = median(completedResults);
  const breakEvenGap = typicalMonthlyResult
    ? typicalMonthlyResult.lt(0)
      ? typicalMonthlyResult.negated()
      : new Prisma.Decimal(0)
    : null;

  return {
    months: decimalMonths.map((month) => ({
      month: month.month,
      totalIncome: moneyString(month.totalIncome),
      totalExpenses: moneyString(month.totalExpenses),
      result: moneyString(month.totalIncome.minus(month.totalExpenses)),
      isCurrentMonth: month.month === params.currentMonth,
    })),
    typicalMonthlyResult: typicalMonthlyResult
      ? moneyString(typicalMonthlyResult)
      : null,
    breakEvenGap: breakEvenGap ? moneyString(breakEvenGap) : null,
    positiveMonthCount: completedResults.filter((result) => result.gt(0)).length,
    negativeMonthCount: completedResults.filter((result) => result.lt(0)).length,
    breakEvenMonthCount: completedResults.filter((result) => result.eq(0)).length,
    completedMonthCount: completedMonths.length,
    hasLimitedHistory: completedMonths.length < 3,
  };
}

export function buildIncomeSpendingConsistencyInsight(params: {
  transactions: SpendingInsightTransaction[];
  firstActivityMonth: string | null;
  currentMonth: string;
  period: InsightsPeriod;
}): IncomeSpendingConsistencyInsight {
  const rangeStart = shiftMonthKey(params.currentMonth, -params.period);
  const firstActivityMonth =
    params.firstActivityMonth && params.firstActivityMonth < params.currentMonth
      ? params.firstActivityMonth
      : null;

  if (!firstActivityMonth) {
    return {
      completedMonthCount: 0,
      hasSufficientHistory: false,
      income: null,
      expenses: null,
      negativeResults: null,
    };
  }

  const activityStartMonth =
    firstActivityMonth > rangeStart ? firstActivityMonth : rangeStart;
  const completedEndMonth = shiftMonthKey(params.currentMonth, -1);
  const monthKeys = listInclusiveMonths(
    activityStartMonth,
    completedEndMonth,
  );
  const monthMap = new Map<string, DecimalMonth>(
    monthKeys.map((month) => [
      month,
      {
        month,
        categorySpending: new Prisma.Decimal(0),
        totalIncome: new Prisma.Decimal(0),
        totalExpenses: new Prisma.Decimal(0),
      },
    ]),
  );

  for (const transaction of params.transactions) {
    const month = transaction.localDate.slice(0, 7);
    const bucket = monthMap.get(month);

    if (!bucket) {
      continue;
    }

    if (transaction.type === "INCOME") {
      bucket.totalIncome = bucket.totalIncome.plus(transaction.amount);
    } else {
      bucket.totalExpenses = bucket.totalExpenses.plus(transaction.amount);
    }
  }

  const completedMonths = Array.from(monthMap.values());

  if (completedMonths.length < 3) {
    return {
      completedMonthCount: completedMonths.length,
      hasSufficientHistory: false,
      income: null,
      expenses: null,
      negativeResults: null,
    };
  }

  const incomeValues = completedMonths.map((month) => month.totalIncome);
  const expenseValues = completedMonths.map((month) => month.totalExpenses);
  const typicalIncome = median(incomeValues);
  const typicalExpenses = median(expenseValues);
  const income = buildConsistencyMetric(incomeValues);
  const expenses = buildConsistencyMetric(expenseValues);

  if (!typicalIncome || !typicalExpenses || !income || !expenses) {
    return {
      completedMonthCount: completedMonths.length,
      hasSufficientHistory: false,
      income: null,
      expenses: null,
      negativeResults: null,
    };
  }

  const negativeResults: NegativeResultContext = {
    totalMonthCount: 0,
    belowTypicalIncomeOnlyCount: 0,
    aboveTypicalSpendingOnlyCount: 0,
    bothCount: 0,
    neitherCount: 0,
  };

  for (const month of completedMonths) {
    if (!month.totalIncome.minus(month.totalExpenses).lt(0)) {
      continue;
    }

    negativeResults.totalMonthCount += 1;
    const hasBelowTypicalIncome = month.totalIncome.lt(typicalIncome);
    const hasAboveTypicalSpending = month.totalExpenses.gt(typicalExpenses);

    if (hasBelowTypicalIncome && hasAboveTypicalSpending) {
      negativeResults.bothCount += 1;
    } else if (hasBelowTypicalIncome) {
      negativeResults.belowTypicalIncomeOnlyCount += 1;
    } else if (hasAboveTypicalSpending) {
      negativeResults.aboveTypicalSpendingOnlyCount += 1;
    } else {
      negativeResults.neitherCount += 1;
    }
  }

  return {
    completedMonthCount: completedMonths.length,
    hasSufficientHistory: true,
    income,
    expenses,
    negativeResults,
  };
}

export function buildSpendingInsight(params: {
  transactions: SpendingInsightTransaction[];
  categoryId: string;
  categoryCreatedMonth: string;
  currentMonth: string;
  period: InsightsPeriod;
}): SpendingInsight {
  const rangeStart = shiftMonthKey(params.currentMonth, -params.period);
  const monthKeys = listInclusiveMonths(rangeStart, params.currentMonth).filter(
    (month) => month >= params.categoryCreatedMonth,
  );
  const monthMap = new Map<string, DecimalMonth>(
    monthKeys.map((month) => [
      month,
      {
        month,
        categorySpending: new Prisma.Decimal(0),
        totalIncome: new Prisma.Decimal(0),
        totalExpenses: new Prisma.Decimal(0),
      },
    ]),
  );

  for (const transaction of params.transactions) {
    const month = transaction.localDate.slice(0, 7);
    const bucket = monthMap.get(month);

    if (!bucket) {
      continue;
    }

    if (transaction.type === "INCOME") {
      bucket.totalIncome = bucket.totalIncome.plus(transaction.amount);
      continue;
    }

    bucket.totalExpenses = bucket.totalExpenses.plus(transaction.amount);

    if (transaction.categoryId === params.categoryId) {
      bucket.categorySpending = bucket.categorySpending.plus(transaction.amount);
    }
  }

  const decimalMonths = Array.from(monthMap.values());
  const completedMonths = decimalMonths.filter(
    (month) => month.month < params.currentMonth,
  );
  const currentMonth = monthMap.get(params.currentMonth) ?? {
    month: params.currentMonth,
    categorySpending: new Prisma.Decimal(0),
    totalIncome: new Prisma.Decimal(0),
    totalExpenses: new Prisma.Decimal(0),
  };
  const typical = median(
    completedMonths.map((month) => month.categorySpending),
  );

  return {
    months: decimalMonths.map((month) => ({
      month: month.month,
      categorySpending: moneyString(month.categorySpending),
      totalExpenses: moneyString(month.totalExpenses),
      actualNet: moneyString(month.totalIncome.minus(month.totalExpenses)),
      isCurrentMonth: month.month === params.currentMonth,
    })),
    typicalSpending: typical ? moneyString(typical) : null,
    currentMonthSpending: moneyString(currentMonth.categorySpending),
    differenceFromTypical: typical
      ? moneyString(currentMonth.categorySpending.minus(typical))
      : null,
    completedMonthCount: completedMonths.length,
    hasLimitedHistory: completedMonths.length < 3,
    hasCategorySpending: decimalMonths.some((month) =>
      month.categorySpending.gt(0),
    ),
  };
}
