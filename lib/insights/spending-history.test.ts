import assert from "node:assert/strict";
import test from "node:test";

import { Prisma } from "@/generated/prisma/client";

import {
  buildIncomeSpendingConsistencyInsight,
  buildExactSpendingChangeInsight,
  buildMonthlyResultInsight,
  buildSpendingChangeInsight,
  buildSpendingCompositionInsight,
  buildSpendingInsight,
  type SpendingInsightTransaction,
} from "@/lib/insights/spending-history";

function transaction(
  input: Omit<SpendingInsightTransaction, "amount"> & { amount: string },
): SpendingInsightTransaction {
  return {
    ...input,
    amount: new Prisma.Decimal(input.amount),
  };
}

test("Insights contributions preserve exact large percentages and canonical unsigned rounded zero", () => {
  const categories = ["previous", "recent", "tiny"].map((id) => ({ id, name: id, isArchived: false }));
  const row = (categoryId: string, month: string, amount: string) =>
    transaction({ type: "EXPENSE", categoryId, localDate: `${month}-01`, amount });
  const input = { categories, firstActivityMonth: "2026-09", currentMonth: "2026-11", requestedWindow: 1 };
  const changes = buildExactSpendingChangeInsight({ ...input, transactions: [
    row("previous", "2026-09", "999999999999.95"), row("recent", "2026-10", "999999999999.98"),
  ] });
  assert.equal(changes.averageMonthlyChange, "0.03");
  assert.equal(changes.categories[0].contributionPercent, "3333333333333266.7");
  const transactions = [row("tiny", "2026-09", "0.01"), row("recent", "2026-10", "100.00")];
  const tiny = buildExactSpendingChangeInsight({ ...input, transactions }).categories[1];
  const former = buildSpendingChangeInsight({ ...input, transactions }).categories[1];
  assert.equal(tiny.change, "-0.01");
  assert.equal(tiny.contributionPercent, "0.0");
  assert.equal(former.contributionPercent, 0);
});

test("builds completed history plus the current month and excludes current spending from the median", () => {
  const insight = buildSpendingInsight({
    categoryId: "groceries",
    categoryCreatedMonth: "2026-01",
    currentMonth: "2026-07",
    period: 3,
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-04-04",
        categoryId: "groceries",
      }),
      transaction({
        type: "EXPENSE",
        amount: "300.00",
        localDate: "2026-06-12",
        categoryId: "groceries",
      }),
      transaction({
        type: "EXPENSE",
        amount: "900.00",
        localDate: "2026-07-09",
        categoryId: "groceries",
      }),
    ],
  });

  assert.deepEqual(
    insight.months.map((month) => [month.month, month.categorySpending]),
    [
      ["2026-04", "100.00"],
      ["2026-05", "0.00"],
      ["2026-06", "300.00"],
      ["2026-07", "900.00"],
    ],
  );
  assert.equal(insight.typicalSpending, "100.00");
  assert.equal(insight.differenceFromTypical, "800.00");
  assert.equal(insight.completedMonthCount, 3);
  assert.equal(insight.hasLimitedHistory, false);
});

test("uses Decimal arithmetic for an even-month median and monthly net context", () => {
  const insight = buildSpendingInsight({
    categoryId: "food",
    categoryCreatedMonth: "2026-05",
    currentMonth: "2026-07",
    period: 6,
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "0.10",
        localDate: "2026-05-10",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "0.20",
        localDate: "2026-06-10",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "10.00",
        localDate: "2026-06-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "2.55",
        localDate: "2026-06-11",
        categoryId: "travel",
      }),
    ],
  });

  assert.equal(insight.typicalSpending, "0.15");
  assert.equal(insight.completedMonthCount, 2);
  assert.equal(insight.hasLimitedHistory, true);
  assert.deepEqual(insight.months[1], {
    month: "2026-06",
    categorySpending: "0.20",
    totalExpenses: "2.75",
    actualNet: "7.25",
    isCurrentMonth: false,
  });
});

test("omits months before category creation and returns an unavailable comparison without completed history", () => {
  const insight = buildSpendingInsight({
    categoryId: "new-category",
    categoryCreatedMonth: "2026-07",
    currentMonth: "2026-07",
    period: 12,
    transactions: [],
  });

  assert.deepEqual(insight.months.map((month) => month.month), ["2026-07"]);
  assert.equal(insight.typicalSpending, null);
  assert.equal(insight.differenceFromTypical, null);
  assert.equal(insight.currentMonthSpending, "0.00");
  assert.equal(insight.hasCategorySpending, false);
});

test("builds monthly results from first activity and counts inactive months after tracking begins", () => {
  const insight = buildMonthlyResultInsight({
    firstActivityMonth: "2026-02",
    currentMonth: "2026-07",
    period: 6,
    transactions: [
      transaction({
        type: "INCOME",
        amount: "100.00",
        localDate: "2026-02-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "150.00",
        localDate: "2026-02-02",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "100.00",
        localDate: "2026-04-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "50.00",
        localDate: "2026-04-02",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "100.00",
        localDate: "2026-05-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "300.00",
        localDate: "2026-05-02",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "500.00",
        localDate: "2026-06-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-06-02",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "1000.00",
        localDate: "2026-07-01",
        categoryId: "salary",
      }),
    ],
  });

  assert.deepEqual(
    insight.months.map((month) => [month.month, month.result]),
    [
      ["2026-02", "-50.00"],
      ["2026-03", "0.00"],
      ["2026-04", "50.00"],
      ["2026-05", "-200.00"],
      ["2026-06", "400.00"],
      ["2026-07", "1000.00"],
    ],
  );
  assert.equal(insight.typicalMonthlyResult, "0.00");
  assert.equal(insight.breakEvenGap, "0.00");
  assert.equal(insight.positiveMonthCount, 2);
  assert.equal(insight.negativeMonthCount, 2);
  assert.equal(insight.breakEvenMonthCount, 1);
  assert.equal(insight.completedMonthCount, 5);
  assert.equal(insight.hasLimitedHistory, false);
});

test("uses a Decimal-safe even median and derives the break-even gap from completed results", () => {
  const insight = buildMonthlyResultInsight({
    firstActivityMonth: "2026-03",
    currentMonth: "2026-07",
    period: 6,
    transactions: [
      transaction({
        type: "INCOME",
        amount: "0.10",
        localDate: "2026-03-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "0.30",
        localDate: "2026-03-02",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "0.10",
        localDate: "2026-04-02",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "0.30",
        localDate: "2026-06-01",
        categoryId: "salary",
      }),
      transaction({
        type: "INCOME",
        amount: "99.00",
        localDate: "2026-07-01",
        categoryId: "salary",
      }),
    ],
  });

  assert.equal(insight.typicalMonthlyResult, "-0.05");
  assert.equal(insight.breakEvenGap, "0.05");
  assert.equal(insight.completedMonthCount, 4);
  assert.equal(insight.positiveMonthCount, 1);
  assert.equal(insight.negativeMonthCount, 2);
  assert.equal(insight.breakEvenMonthCount, 1);
});

test("returns a zero break-even gap for a positive typical result", () => {
  const insight = buildMonthlyResultInsight({
    firstActivityMonth: "2026-05",
    currentMonth: "2026-07",
    period: 3,
    transactions: [
      transaction({
        type: "INCOME",
        amount: "200.00",
        localDate: "2026-05-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-05-02",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "300.00",
        localDate: "2026-06-01",
        categoryId: "salary",
      }),
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-06-02",
        categoryId: "food",
      }),
    ],
  });

  assert.equal(insight.typicalMonthlyResult, "150.00");
  assert.equal(insight.breakEvenGap, "0.00");
  assert.equal(insight.hasLimitedHistory, true);
});

test("keeps baselines unavailable without completed activity", () => {
  const noActivity = buildMonthlyResultInsight({
    firstActivityMonth: null,
    currentMonth: "2026-07",
    period: 12,
    transactions: [],
  });
  const currentActivity = buildMonthlyResultInsight({
    firstActivityMonth: "2026-07",
    currentMonth: "2026-07",
    period: 12,
    transactions: [
      transaction({
        type: "INCOME",
        amount: "500.00",
        localDate: "2026-07-01",
        categoryId: "salary",
      }),
    ],
  });

  assert.deepEqual(noActivity.months, []);
  assert.equal(noActivity.typicalMonthlyResult, null);
  assert.equal(noActivity.breakEvenGap, null);
  assert.equal(noActivity.completedMonthCount, 0);
  assert.deepEqual(currentActivity.months, [
    {
      month: "2026-07",
      totalIncome: "500.00",
      totalExpenses: "0.00",
      result: "500.00",
      isCurrentMonth: true,
    },
  ]);
  assert.equal(currentActivity.typicalMonthlyResult, null);
  assert.equal(currentActivity.breakEvenGap, null);
  assert.equal(currentActivity.positiveMonthCount, 0);
});

test("builds Decimal-safe composition from completed expense months", () => {
  const insight = buildSpendingCompositionInsight({
    currentMonth: "2026-07",
    period: 3,
    categories: [
      { id: "food", name: "Food", isArchived: false },
      { id: "travel", name: "Travel", isArchived: true },
      { id: "unused", name: "Unused", isArchived: false },
    ],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "0.10",
        localDate: "2026-04-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "0.20",
        localDate: "2026-05-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "0.70",
        localDate: "2026-06-01",
        categoryId: "travel",
      }),
      transaction({
        type: "INCOME",
        amount: "100.00",
        localDate: "2026-05-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "50.00",
        localDate: "2026-03-31",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "75.00",
        localDate: "2026-07-01",
        categoryId: "travel",
      }),
    ],
  });

  assert.equal(insight.totalExpenses, "1.00");
  assert.deepEqual(insight.categories, [
    {
      categoryId: "travel",
      categoryName: "Travel",
      isArchived: true,
      total: "0.70",
      sharePercent: 70,
    },
    {
      categoryId: "food",
      categoryName: "Food",
      isArchived: false,
      total: "0.30",
      sharePercent: 30,
    },
  ]);
});

test("sorts equal composition totals alphabetically and rounds shares", () => {
  const insight = buildSpendingCompositionInsight({
    currentMonth: "2026-07",
    period: 6,
    categories: [
      { id: "travel", name: "Travel", isArchived: false },
      { id: "food", name: "Food", isArchived: false },
      { id: "housing", name: "Housing", isArchived: false },
    ],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "1.00",
        localDate: "2026-06-01",
        categoryId: "travel",
      }),
      transaction({
        type: "EXPENSE",
        amount: "1.00",
        localDate: "2026-06-02",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "1.00",
        localDate: "2026-06-03",
        categoryId: "housing",
      }),
    ],
  });

  assert.deepEqual(
    insight.categories.map((category) => [
      category.categoryName,
      category.sharePercent,
    ]),
    [
      ["Food", 33.3],
      ["Housing", 33.3],
      ["Travel", 33.3],
    ],
  );
});

test("uses the selected completed-month boundary for every supported period", () => {
  for (const period of [3, 6, 12] as const) {
    const startMonth =
      period === 3 ? "2026-04" : period === 6 ? "2026-01" : "2025-07";
    const beforeStartMonth =
      period === 3 ? "2026-03" : period === 6 ? "2025-12" : "2025-06";
    const insight = buildSpendingCompositionInsight({
      currentMonth: "2026-07",
      period,
      categories: [{ id: "food", name: "Food", isArchived: false }],
      transactions: [
        transaction({
          type: "EXPENSE",
          amount: "10.00",
          localDate: `${startMonth}-01`,
          categoryId: "food",
        }),
        transaction({
          type: "EXPENSE",
          amount: "20.00",
          localDate: `${beforeStartMonth}-28`,
          categoryId: "food",
        }),
      ],
    });

    assert.equal(insight.totalExpenses, "10.00");
    assert.equal(insight.categories[0]?.sharePercent, 100);
  }
});

test("returns an empty composition without completed expense activity", () => {
  const noExpenses = buildSpendingCompositionInsight({
    currentMonth: "2026-07",
    period: 12,
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "INCOME",
        amount: "100.00",
        localDate: "2026-06-01",
        categoryId: "food",
      }),
    ],
  });
  const currentMonthOnly = buildSpendingCompositionInsight({
    currentMonth: "2026-07",
    period: 12,
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-07-01",
        categoryId: "food",
      }),
    ],
  });

  assert.deepEqual(noExpenses, {
    totalExpenses: "0.00",
    categories: [],
  });
  assert.deepEqual(currentMonthOnly, {
    totalExpenses: "0.00",
    categories: [],
  });
});

test("normalizes spending change windows and defaults to three months", () => {
  const defaultInsight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-07",
    categories: [],
    transactions: [],
  });
  const sixMonthInsight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-07",
    requestedWindow: "6",
    requestedTargetMonth: "2026-02",
    categories: [],
    transactions: [],
  });
  const oneMonthInsight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-07",
    requestedWindow: "1",
    categories: [],
    transactions: [],
  });
  const invalidInsight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-07",
    requestedWindow: "4",
    categories: [],
    transactions: [],
  });
  const fallbackInsight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-05",
    categories: [],
    transactions: [],
  });
  const elevenTrackedMonths = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-08",
    requestedWindow: 6,
    categories: [],
    transactions: [],
  });

  assert.deepEqual(defaultInsight.availableWindows, [1, 3, 6]);
  assert.equal(defaultInsight.window, 3);
  assert.equal(defaultInsight.selectedTargetMonth, null);
  assert.equal(sixMonthInsight.window, 6);
  assert.equal(sixMonthInsight.selectedTargetMonth, null);
  assert.equal(sixMonthInsight.previousStartMonth, "2025-07");
  assert.equal(sixMonthInsight.previousEndMonth, "2025-12");
  assert.equal(sixMonthInsight.recentStartMonth, "2026-01");
  assert.equal(sixMonthInsight.recentEndMonth, "2026-06");
  assert.equal(oneMonthInsight.window, 1);
  assert.equal(oneMonthInsight.selectedTargetMonth, "2026-06");
  assert.equal(oneMonthInsight.previousStartMonth, "2026-05");
  assert.equal(oneMonthInsight.previousEndMonth, "2026-05");
  assert.equal(oneMonthInsight.recentStartMonth, "2026-06");
  assert.equal(oneMonthInsight.recentEndMonth, "2026-06");
  assert.equal(invalidInsight.window, 3);
  assert.deepEqual(fallbackInsight.availableWindows, [1]);
  assert.equal(fallbackInsight.window, 1);
  assert.deepEqual(fallbackInsight.availableTargetMonths, ["2026-06"]);
  assert.deepEqual(elevenTrackedMonths.availableWindows, [1, 3]);
  assert.equal(elevenTrackedMonths.window, 3);
});

test("offers the latest eleven consecutive month targets newest first", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2020-01",
    requestedWindow: 1,
    categories: [],
    transactions: [],
  });

  assert.deepEqual(insight.availableTargetMonths, [
    "2026-06",
    "2026-05",
    "2026-04",
    "2026-03",
    "2026-02",
    "2026-01",
    "2025-12",
    "2025-11",
    "2025-10",
    "2025-09",
    "2025-08",
  ]);
  assert.equal(insight.selectedTargetMonth, "2026-06");
});

test("selects a historical consecutive pair and normalizes invalid targets", () => {
  const selectedInsight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 1,
    requestedTargetMonth: "2026-04",
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-03-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "160.00",
        localDate: "2026-04-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "999.00",
        localDate: "2026-06-01",
        categoryId: "food",
      }),
    ],
  });
  const futureTarget = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 1,
    requestedTargetMonth: "2026-07",
    categories: [],
    transactions: [],
  });
  const beforeTrackingTarget = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-03",
    requestedWindow: 1,
    requestedTargetMonth: "2026-03",
    categories: [],
    transactions: [],
  });
  const outsideBoundedHistory = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2020-01",
    requestedWindow: 1,
    requestedTargetMonth: "2025-07",
    categories: [],
    transactions: [],
  });

  assert.equal(selectedInsight.selectedTargetMonth, "2026-04");
  assert.equal(selectedInsight.previousStartMonth, "2026-03");
  assert.equal(selectedInsight.previousEndMonth, "2026-03");
  assert.equal(selectedInsight.recentStartMonth, "2026-04");
  assert.equal(selectedInsight.recentEndMonth, "2026-04");
  assert.equal(selectedInsight.previousMonthlyAverage, "100.00");
  assert.equal(selectedInsight.recentMonthlyAverage, "160.00");
  assert.equal(selectedInsight.averageMonthlyChange, "60.00");
  assert.equal(futureTarget.selectedTargetMonth, "2026-06");
  assert.deepEqual(beforeTrackingTarget.availableTargetMonths, [
    "2026-06",
    "2026-05",
    "2026-04",
  ]);
  assert.equal(beforeTrackingTarget.selectedTargetMonth, "2026-06");
  assert.equal(outsideBoundedHistory.selectedTargetMonth, "2026-06");
  assert.equal(outsideBoundedHistory.previousStartMonth, "2026-05");
});

test("uses the twelfth completed month as the oldest pair baseline", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2020-01",
    requestedWindow: 1,
    requestedTargetMonth: "2025-08",
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "80.00",
        localDate: "2025-07-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2025-08-01",
        categoryId: "food",
      }),
    ],
  });

  assert.equal(insight.selectedTargetMonth, "2025-08");
  assert.equal(insight.previousStartMonth, "2025-07");
  assert.equal(insight.recentStartMonth, "2025-08");
  assert.equal(insight.previousMonthlyAverage, "80.00");
  assert.equal(insight.recentMonthlyAverage, "100.00");
  assert.equal(insight.averageMonthlyChange, "20.00");
});

test("keeps an eligible historical zero-expense month in its selected pair", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 1,
    requestedTargetMonth: "2026-05",
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-04-01",
        categoryId: "food",
      }),
    ],
  });

  assert.equal(insight.previousStartMonth, "2026-04");
  assert.equal(insight.recentStartMonth, "2026-05");
  assert.equal(insight.previousMonthlyAverage, "100.00");
  assert.equal(insight.recentMonthlyAverage, "0.00");
  assert.equal(insight.averageMonthlyChange, "-100.00");
  assert.equal(insight.hasExpenseActivity, true);
});

test("uses exact consecutive period boundaries and excludes the current month", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 3,
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "60.00",
        localDate: "2026-01-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "30.00",
        localDate: "2026-04-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "999.00",
        localDate: "2026-07-01",
        categoryId: "food",
      }),
    ],
  });

  assert.equal(insight.previousStartMonth, "2026-01");
  assert.equal(insight.previousEndMonth, "2026-03");
  assert.equal(insight.recentStartMonth, "2026-04");
  assert.equal(insight.recentEndMonth, "2026-06");
  assert.equal(insight.previousMonthlyAverage, "20.00");
  assert.equal(insight.recentMonthlyAverage, "10.00");
  assert.equal(insight.averageMonthlyChange, "-10.00");
});

test("calculates Decimal-safe category drivers and contribution offsets", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 3,
    categories: [
      { id: "food", name: "Food", isArchived: false },
      { id: "travel", name: "Travel", isArchived: true },
      { id: "unused", name: "Unused", isArchived: false },
    ],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "0.10",
        localDate: "2026-01-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "0.20",
        localDate: "2026-01-02",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "6.00",
        localDate: "2026-03-03",
        categoryId: "travel",
      }),
      transaction({
        type: "EXPENSE",
        amount: "3.90",
        localDate: "2026-06-01",
        categoryId: "food",
      }),
      transaction({
        type: "INCOME",
        amount: "500.00",
        localDate: "2026-06-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "99.00",
        localDate: "2026-07-01",
        categoryId: "travel",
      }),
    ],
  });

  assert.equal(insight.previousMonthlyAverage, "2.10");
  assert.equal(insight.recentMonthlyAverage, "1.30");
  assert.equal(insight.averageMonthlyChange, "-0.80");
  assert.equal(insight.hasExpenseActivity, true);
  assert.deepEqual(insight.categories, [
    {
      categoryId: "travel",
      categoryName: "Travel",
      isArchived: true,
      previousMonthlyAverage: "2.00",
      recentMonthlyAverage: "0.00",
      change: "-2.00",
      contributionPercent: 250,
    },
    {
      categoryId: "food",
      categoryName: "Food",
      isArchived: false,
      previousMonthlyAverage: "0.10",
      recentMonthlyAverage: "1.30",
      change: "1.20",
      contributionPercent: -150,
    },
  ]);
});

test("rounds spending change contribution percentages to one decimal", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 1,
    categories: [
      { id: "food", name: "Food", isArchived: false },
      { id: "housing", name: "Housing", isArchived: false },
    ],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "1.00",
        localDate: "2026-06-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "2.00",
        localDate: "2026-06-02",
        categoryId: "housing",
      }),
    ],
  });

  assert.deepEqual(
    insight.categories.map((category) => [
      category.categoryName,
      category.contributionPercent,
    ]),
    [
      ["Housing", 66.7],
      ["Food", 33.3],
    ],
  );
});

test("keeps new recent-period categories and sorts equal changes alphabetically", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 1,
    categories: [
      { id: "beta", name: "Beta", isArchived: false },
      { id: "alpha", name: "Alpha", isArchived: false },
    ],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "10.00",
        localDate: "2026-06-01",
        categoryId: "beta",
      }),
      transaction({
        type: "EXPENSE",
        amount: "10.00",
        localDate: "2026-06-02",
        categoryId: "alpha",
      }),
    ],
  });

  assert.deepEqual(insight.categories, [
    {
      categoryId: "alpha",
      categoryName: "Alpha",
      isArchived: false,
      previousMonthlyAverage: "0.00",
      recentMonthlyAverage: "10.00",
      change: "10.00",
      contributionPercent: 50,
    },
    {
      categoryId: "beta",
      categoryName: "Beta",
      isArchived: false,
      previousMonthlyAverage: "0.00",
      recentMonthlyAverage: "10.00",
      change: "10.00",
      contributionPercent: 50,
    },
  ]);
});

test("preserves positive and negative sub-cent average monthly changes", () => {
  const category = [{ id: "food", name: "Food", isArchived: false }];
  const positiveInsight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 3,
    categories: category,
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "300.00",
        localDate: "2026-01-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "300.01",
        localDate: "2026-04-01",
        categoryId: "food",
      }),
    ],
  });
  const negativeInsight = buildSpendingChangeInsight({
    currentMonth: "2027-01",
    firstActivityMonth: "2026-01",
    requestedWindow: 6,
    categories: category,
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "600.01",
        localDate: "2026-01-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "600.00",
        localDate: "2026-07-01",
        categoryId: "food",
      }),
    ],
  });
  const expectedPositiveChange = new Prisma.Decimal("0.01").dividedBy(3);
  const expectedNegativeChange = new Prisma.Decimal("-0.01").dividedBy(6);

  assert.equal(
    new Prisma.Decimal(positiveInsight.averageMonthlyChange ?? 0).eq(
      expectedPositiveChange,
    ),
    true,
  );
  assert.equal(positiveInsight.categories[0]?.contributionPercent, 100);
  assert.equal(
    new Prisma.Decimal(positiveInsight.categories[0]?.change ?? 0).eq(
      expectedPositiveChange,
    ),
    true,
  );
  assert.equal(
    new Prisma.Decimal(negativeInsight.averageMonthlyChange ?? 0).eq(
      expectedNegativeChange,
    ),
    true,
  );
  assert.equal(negativeInsight.categories[0]?.contributionPercent, 100);
  assert.equal(
    new Prisma.Decimal(negativeInsight.categories[0]?.change ?? 0).eq(
      expectedNegativeChange,
    ),
    true,
  );
});

test("preserves offsetting sub-cent category changes against large period totals", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 3,
    categories: [
      { id: "food", name: "Food", isArchived: false },
      { id: "housing", name: "Housing", isArchived: false },
    ],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "999999999999.98",
        localDate: "2026-01-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "300.01",
        localDate: "2026-01-02",
        categoryId: "housing",
      }),
      transaction({
        type: "EXPENSE",
        amount: "999999999999.99",
        localDate: "2026-04-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "300.00",
        localDate: "2026-04-02",
        categoryId: "housing",
      }),
    ],
  });

  assert.equal(insight.averageMonthlyChange, "0.00");
  assert.deepEqual(insight.categories.map((category) => category.categoryId), [
    "food",
    "housing",
  ]);
  const expectedChange = new Prisma.Decimal("0.01").dividedBy(3);
  assert.equal(
    new Prisma.Decimal(insight.categories[0].change).eq(expectedChange),
    true,
  );
  assert.equal(
    new Prisma.Decimal(insight.categories[1].change).eq(expectedChange.negated()),
    true,
  );
  assert.deepEqual(
    insight.categories.map((category) => category.contributionPercent),
    [null, null],
  );
});

test("keeps offsetting category changes when the total is unchanged", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 1,
    categories: [
      { id: "travel", name: "Travel", isArchived: false },
      { id: "food", name: "Food", isArchived: false },
      { id: "housing", name: "Housing", isArchived: false },
    ],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-05-01",
        categoryId: "food",
      }),
      transaction({
        type: "EXPENSE",
        amount: "50.00",
        localDate: "2026-05-02",
        categoryId: "housing",
      }),
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-06-01",
        categoryId: "travel",
      }),
      transaction({
        type: "EXPENSE",
        amount: "50.00",
        localDate: "2026-06-02",
        categoryId: "housing",
      }),
    ],
  });

  assert.equal(insight.averageMonthlyChange, "0.00");
  assert.deepEqual(
    insight.categories.map((category) => [
      category.categoryName,
      category.change,
      category.contributionPercent,
    ]),
    [
      ["Food", "-100.00", null],
      ["Travel", "100.00", null],
    ],
  );
});

test("treats tracked zero-expense months as valid comparisons", () => {
  const insight = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    requestedWindow: 3,
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "300.00",
        localDate: "2026-01-01",
        categoryId: "food",
      }),
    ],
  });

  assert.equal(insight.recentMonthlyAverage, "0.00");
  assert.equal(insight.averageMonthlyChange, "-100.00");
  assert.equal(insight.hasExpenseActivity, true);
  assert.equal(insight.categories[0]?.recentMonthlyAverage, "0.00");
});

test("returns explicit empty and insufficient-history change states", () => {
  const noExpenses = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [],
  });
  const insufficientHistory = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-06",
    categories: [],
    transactions: [],
  });
  const currentMonthOnly = buildSpendingChangeInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-07",
    categories: [{ id: "food", name: "Food", isArchived: false }],
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: "2026-07-01",
        categoryId: "food",
      }),
    ],
  });

  assert.equal(noExpenses.hasExpenseActivity, false);
  assert.equal(noExpenses.previousMonthlyAverage, "0.00");
  assert.equal(noExpenses.recentMonthlyAverage, "0.00");
  assert.deepEqual(noExpenses.categories, []);
  assert.equal(insufficientHistory.window, null);
  assert.equal(insufficientHistory.previousStartMonth, null);
  assert.equal(insufficientHistory.averageMonthlyChange, null);
  assert.deepEqual(insufficientHistory.availableWindows, []);
  assert.equal(currentMonthOnly.window, null);
  assert.equal(currentMonthOnly.hasExpenseActivity, false);
});

test("calculates Decimal-safe medians and interpolated quartiles", () => {
  const evenInsight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-05",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: ["100.00", "200.00", "300.00", "400.00"].flatMap(
      (amount, index) => {
        const month = `2026-${String(index + 1).padStart(2, "0")}`;

        return [
          transaction({
            type: "INCOME",
            amount,
            localDate: `${month}-01`,
            categoryId: "income",
          }),
          transaction({
            type: "EXPENSE",
            amount,
            localDate: `${month}-02`,
            categoryId: "expense",
          }),
        ];
      },
    ),
  });
  const oddInsight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-06",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: ["100.00", "200.00", "300.00", "400.00", "500.00"].map(
      (amount, index) =>
        transaction({
          type: "INCOME",
          amount,
          localDate: `2026-${String(index + 1).padStart(2, "0")}-01`,
          categoryId: "income",
        }),
    ),
  });

  assert.deepEqual(evenInsight.income, {
    typical: "250.00",
    minimum: "100.00",
    maximum: "400.00",
    lowerQuartile: "175.00",
    upperQuartile: "325.00",
    variationPercent: "30",
    variationLevel: "HIGH",
  });
  assert.equal(oddInsight.income?.typical, "300.00");
  assert.equal(oddInsight.income?.lowerQuartile, "200.00");
  assert.equal(oddInsight.income?.upperQuartile, "400.00");
  assert.equal(
    new Prisma.Decimal(oddInsight.income?.variationPercent ?? 0).eq(
      new Prisma.Decimal(100).dividedBy(3),
    ),
    true,
  );
});

test("preserves Decimal precision in consistency quartiles and variation", () => {
  const insight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-05",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: ["0.10", "0.20", "0.30", "0.40"].map((amount, index) =>
      transaction({
        type: "INCOME",
        amount,
        localDate: `2026-${String(index + 1).padStart(2, "0")}-01`,
        categoryId: "income",
      }),
    ),
  });

  assert.equal(insight.income?.typical, "0.25");
  assert.equal(insight.income?.lowerQuartile, "0.175");
  assert.equal(insight.income?.upperQuartile, "0.325");
  assert.equal(insight.income?.variationPercent, "30");
});

test("applies the quartile-variation label boundaries", () => {
  const boundaryInsight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-06",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: [
      ...["80", "90", "100", "110", "120"].map((amount, index) =>
        transaction({
          type: "INCOME",
          amount,
          localDate: `2026-${String(index + 1).padStart(2, "0")}-01`,
          categoryId: "income",
        }),
      ),
      ...["50", "75", "100", "125", "150"].map((amount, index) =>
        transaction({
          type: "EXPENSE",
          amount,
          localDate: `2026-${String(index + 1).padStart(2, "0")}-02`,
          categoryId: "expense",
        }),
      ),
    ],
  });
  const aboveBoundaryInsight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-06",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: ["50", "74", "100", "126", "150"].map(
      (amount, index) =>
        transaction({
          type: "INCOME",
          amount,
          localDate: `2026-${String(index + 1).padStart(2, "0")}-01`,
          categoryId: "income",
        }),
    ),
  });
  const immediatelyAboveBoundaries = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-06",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: [
      ...["800", "899", "1000", "1101", "1200"].map((amount, index) =>
        transaction({
          type: "INCOME",
          amount,
          localDate: `2026-${String(index + 1).padStart(2, "0")}-01`,
          categoryId: "income",
        }),
      ),
      ...["700", "749", "1000", "1251", "1300"].map((amount, index) =>
        transaction({
          type: "EXPENSE",
          amount,
          localDate: `2026-${String(index + 1).padStart(2, "0")}-02`,
          categoryId: "expense",
        }),
      ),
    ],
  });

  assert.equal(boundaryInsight.income?.variationPercent, "10");
  assert.equal(boundaryInsight.income?.variationLevel, "LOW");
  assert.equal(boundaryInsight.expenses?.variationPercent, "25");
  assert.equal(boundaryInsight.expenses?.variationLevel, "MODERATE");
  assert.equal(aboveBoundaryInsight.income?.variationPercent, "26");
  assert.equal(aboveBoundaryInsight.income?.variationLevel, "HIGH");
  assert.equal(immediatelyAboveBoundaries.income?.variationPercent, "10.1");
  assert.equal(immediatelyAboveBoundaries.income?.variationLevel, "MODERATE");
  assert.equal(immediatelyAboveBoundaries.expenses?.variationPercent, "25.1");
  assert.equal(immediatelyAboveBoundaries.expenses?.variationLevel, "HIGH");
});

test("distinguishes intermittent activity from no recorded activity", () => {
  const insight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: [
      transaction({
        type: "INCOME",
        amount: "100.00",
        localDate: "2026-06-01",
        categoryId: "income",
      }),
    ],
  });

  assert.equal(insight.income?.variationLevel, "INTERMITTENT");
  assert.equal(insight.income?.variationPercent, null);
  assert.equal(insight.expenses?.variationLevel, "NO_ACTIVITY");
  assert.equal(insight.expenses?.variationPercent, null);
});

test("uses selected completed-period boundaries and excludes the current month", () => {
  const transactions = [
    transaction({
      type: "INCOME",
      amount: "900.00",
      localDate: "2026-03-01",
      categoryId: "income",
    }),
    transaction({
      type: "INCOME",
      amount: "200.00",
      localDate: "2026-04-01",
      categoryId: "income",
    }),
    transaction({
      type: "INCOME",
      amount: "999.00",
      localDate: "2026-07-01",
      categoryId: "income",
    }),
  ];
  const threeMonths = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-01",
    period: 3,
    transactions,
  });
  const sixMonths = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-01",
    period: 6,
    transactions,
  });
  const twelveMonths = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2025-01",
    period: 12,
    transactions,
  });

  assert.equal(threeMonths.completedMonthCount, 3);
  assert.equal(threeMonths.income?.maximum, "200.00");
  assert.equal(sixMonths.completedMonthCount, 6);
  assert.equal(twelveMonths.completedMonthCount, 12);
});

test("starts consistency history at first activity and retains later zero months", () => {
  const insight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-07",
    firstActivityMonth: "2026-04",
    period: 6,
    transactions: [
      transaction({
        type: "INCOME",
        amount: "999.00",
        localDate: "2026-03-01",
        categoryId: "income",
      }),
      transaction({
        type: "INCOME",
        amount: "100.00",
        localDate: "2026-04-01",
        categoryId: "income",
      }),
      transaction({
        type: "EXPENSE",
        amount: "50.00",
        localDate: "2026-04-02",
        categoryId: "expense",
      }),
      transaction({
        type: "INCOME",
        amount: "300.00",
        localDate: "2026-06-01",
        categoryId: "income",
      }),
      transaction({
        type: "EXPENSE",
        amount: "400.00",
        localDate: "2026-06-02",
        categoryId: "expense",
      }),
    ],
  });

  assert.equal(insight.completedMonthCount, 3);
  assert.equal(insight.income?.typical, "100.00");
  assert.equal(insight.income?.maximum, "300.00");
  assert.deepEqual(insight.negativeResults, {
    totalMonthCount: 1,
    belowTypicalIncomeOnlyCount: 0,
    aboveTypicalSpendingOnlyCount: 1,
    bothCount: 0,
    neitherCount: 0,
  });
});

test("uses quartiles rather than observed extremes for variation", () => {
  const insight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-06",
    firstActivityMonth: "2026-01",
    period: 6,
    transactions: ["100", "100", "100", "100", "1000"].map(
      (amount, index) =>
        transaction({
          type: "INCOME",
          amount,
          localDate: `2026-${String(index + 1).padStart(2, "0")}-01`,
          categoryId: "income",
        }),
    ),
  });

  assert.equal(insight.income?.minimum, "100.00");
  assert.equal(insight.income?.maximum, "1000.00");
  assert.equal(insight.income?.lowerQuartile, "100.00");
  assert.equal(insight.income?.upperQuartile, "100.00");
  assert.equal(insight.income?.variationPercent, "0");
  assert.equal(insight.income?.variationLevel, "LOW");
});

test("classifies every negative-result context against typical values", () => {
  const monthlyValues = [
    ["50", "120"],
    ["100", "150"],
    ["50", "150"],
    ["100", "120"],
    ["100", "120"],
    ["150", "90"],
    ["150", "90"],
  ];
  const insight = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-08",
    firstActivityMonth: "2026-01",
    period: 12,
    transactions: monthlyValues.flatMap(([income, expenses], index) => {
      const month = `2026-${String(index + 1).padStart(2, "0")}`;

      return [
        transaction({
          type: "INCOME",
          amount: income ?? "0",
          localDate: `${month}-01`,
          categoryId: "income",
        }),
        transaction({
          type: "EXPENSE",
          amount: expenses ?? "0",
          localDate: `${month}-02`,
          categoryId: "expense",
        }),
      ];
    }),
  });

  assert.equal(insight.income?.typical, "100.00");
  assert.equal(insight.expenses?.typical, "120.00");
  assert.deepEqual(insight.negativeResults, {
    totalMonthCount: 5,
    belowTypicalIncomeOnlyCount: 1,
    aboveTypicalSpendingOnlyCount: 1,
    bothCount: 1,
    neitherCount: 2,
  });
});

test("returns no-negative and insufficient consistency states", () => {
  const noNegativeResults = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-04",
    firstActivityMonth: "2026-01",
    period: 3,
    transactions: ["01", "02", "03"].flatMap((month) => [
      transaction({
        type: "INCOME",
        amount: "200.00",
        localDate: `2026-${month}-01`,
        categoryId: "income",
      }),
      transaction({
        type: "EXPENSE",
        amount: "100.00",
        localDate: `2026-${month}-02`,
        categoryId: "expense",
      }),
    ]),
  });
  const noCompletedHistory = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-04",
    firstActivityMonth: null,
    period: 12,
    transactions: [],
  });
  const oneCompletedMonth = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-04",
    firstActivityMonth: "2026-03",
    period: 12,
    transactions: [],
  });
  const twoCompletedMonths = buildIncomeSpendingConsistencyInsight({
    currentMonth: "2026-04",
    firstActivityMonth: "2026-02",
    period: 12,
    transactions: [
      transaction({
        type: "EXPENSE",
        amount: "999.00",
        localDate: "2026-04-01",
        categoryId: "expense",
      }),
    ],
  });

  assert.equal(noNegativeResults.negativeResults?.totalMonthCount, 0);
  assert.equal(noCompletedHistory.completedMonthCount, 0);
  assert.equal(noCompletedHistory.hasSufficientHistory, false);
  assert.equal(oneCompletedMonth.completedMonthCount, 1);
  assert.equal(oneCompletedMonth.income, null);
  assert.equal(twoCompletedMonths.completedMonthCount, 2);
  assert.equal(twoCompletedMonths.expenses, null);
});
