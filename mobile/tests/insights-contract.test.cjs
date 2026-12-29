const assert = require("node:assert/strict");
const test = require("node:test");
const { createAccountApi } = require("../src/auth/account-api.ts");

const range = { startMonth: "2026-06", endMonth: "2026-11" };
const expenseCategory = { categoryId: "archived", categoryName: "Fictional expense", isArchived: true };
const response = {
  currency: "EUR", localDate: "2026-12-15", currentMonth: "2026-12",
  selection: { period: 6, selectedCategoryId: "archived", changeWindow: 3, changeMonth: null },
  history: { requestedRange: range, coveredRange: range, completedMonthCount: 6 },
  expenseCategories: [{ id: "archived", name: "Fictional expense", isArchived: true }],
  monthlyResult: { months: [], typicalMonthlyResult: "0.00", breakEvenGap: "0.00", positiveMonthCount: 0,
    negativeMonthCount: 0, breakEvenMonthCount: 6, completedMonthCount: 6, hasLimitedHistory: false },
  consistency: { completedMonthCount: 6, hasSufficientHistory: true,
    income: { typical: "0.00", minimum: "0.00", maximum: "0.00", lowerQuartile: "0.00", upperQuartile: "0.00",
      variationPercent: null, variationLevel: "NO_ACTIVITY" },
    expenses: { typical: "0.025", minimum: "0.00", maximum: "0.07", lowerQuartile: "0.005", upperQuartile: "0.04",
      variationPercent: "77.777777777777777778", variationLevel: "HIGH" },
    negativeResults: null },
  composition: { totalExpenses: "0.07", categories: [{ ...expenseCategory, total: "0.07", sharePercent: "100.0" }] },
  categoryTrend: { typicalSpending: null, currentMonthSpending: "0.00", differenceFromTypical: null, completedMonthCount: 0,
    hasLimitedHistory: true, hasCategorySpending: false, months: [{ month: "2026-12", categorySpending: "0.00", totalExpenses: "0.00",
      actualNet: "0.00", isCurrentMonth: true }] },
  drivers: { availableWindows: [1, 3], window: 3, availableTargetMonths: ["2026-11"], selectedTargetMonth: null,
    previousStartMonth: "2026-06", previousEndMonth: "2026-08", recentStartMonth: "2026-09", recentEndMonth: "2026-11",
    previousMonthlyAverage: "999999999999.99", recentMonthlyAverage: "999999999999.98666667",
    averageMonthlyChange: "-0.0033333333333333333333", hasExpenseActivity: true,
    categories: [{ ...expenseCategory, previousMonthlyAverage: "999999999999.99", recentMonthlyAverage: "0.00",
      change: "-999999999999.99", contributionPercent: "9999999999999900.0" }] },
  unusualMonths: { completedMonthCount: 6, minimumHistoryMonthCount: 6, hasSufficientHistory: true, months: [
    { month: "2026-10", observations: [{ id: "finding", month: "2026-10", metric: "MONTHLY_RESULT", direction: "LOW",
      actual: "-0.07", typical: "-0.005", categoryId: null, categoryName: null, isArchivedCategory: false }] },
  ] },
  yearOverYear: { completedMonthCount: 6, minimumHistoryMonthCount: 24, hasSufficientHistory: false,
    previousStartMonth: "2024-12", previousEndMonth: "2025-11", recentStartMonth: "2025-12", recentEndMonth: "2026-11",
    income: null, expenses: null, result: null, categories: [] },
};

test("Insights GET decodes all seven analysis payloads without changing exact strings or availability", async (t) => {
  const fetch = t.mock.fn(async () => Response.json({ data: response }));
  const api = createAccountApi("https://fixture.invalid", fetch);
  const query = { period: 6, changeWindow: 3, categoryId: "archived" };
  assert.deepEqual(await api.insights(query, "access", new AbortController().signal), response);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(url).pathname, "/api/v1/insights");
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), { categoryId: "archived", period: "6", changeWindow: "3" });
  assert.equal(options.headers.Authorization, "Bearer access");
  assert.equal(options.method, "GET");
});

test("Insights GET rejects numeric financial values instead of rounding or substituting zeros", async () => {
  const wrong = structuredClone(response);
  wrong.drivers.categories[0].contributionPercent = Number(wrong.drivers.categories[0].contributionPercent);
  const api = createAccountApi("https://fixture.invalid", async () => Response.json({ data: wrong }));
  await assert.rejects(api.insights({}, "access", new AbortController().signal), { code: "INVALID_RESPONSE" });
});

test("Insights GET sends a historical pair only for the one-month comparison", async (t) => {
  const fetch = t.mock.fn(async () => Response.json({ data: response }));
  const api = createAccountApi("https://fixture.invalid", fetch);
  for (const changeWindow of [1, 3, 6, undefined]) {
    await api.insights({ changeWindow, changeMonth: "2026-10" }, "access", new AbortController().signal);
    const [url] = fetch.mock.calls.at(-1).arguments;
    assert.equal(new URL(url).searchParams.get("changeMonth"), changeWindow === 1 ? "2026-10" : null);
  }
});
