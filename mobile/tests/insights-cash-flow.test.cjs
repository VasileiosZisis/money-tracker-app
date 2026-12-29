const assert = require("node:assert/strict");
const { test } = require("node:test");
const { QueryClient, QueryObserver } = require("@tanstack/react-query");
const { cashFlowPeriods, cashFlowPresentation, cashFlowQuery, cashFlowTransactionFilters, defaultCashFlowPeriod,
  inspectedCashFlowMonth, matchCashFlowResponse } = require("../src/finance/insights-cash-flow.ts");
const { cashFlowMarkerOrder, cashFlowMarkerStyle, chartIndexAt, chartPointX, chartTicks, showCashFlowTickMarker, showLineMarker } =
  require("../src/components/chart-geometry.ts");

const clock = { currency: "USD", localDate: "2026-12-31", currentMonth: "2026-12", timeZone: "Europe/Chisinau" };
const point = (month, totalIncome, totalExpenses, result, isCurrentMonth = false) =>
  ({ month, totalIncome, totalExpenses, result, isCurrentMonth });
const november = point("2026-11", "9007199254740993.01", "9007199254740993.02", "-0.01");
const december = point("2026-12", "1250.16", "1250.00", "0.16", true);
const emptyResult = { months: [], typicalMonthlyResult: null, breakEvenGap: null, positiveMonthCount: 0,
  negativeMonthCount: 0, breakEvenMonthCount: 0, completedMonthCount: 0, hasLimitedHistory: true };
const payload = (period = 6, monthlyResult = emptyResult, coveredRange = null) => ({
  ...clock, selection: { period }, monthlyResult,
  history: { requestedRange: { startMonth: "2026-06", endMonth: "2026-11" }, coveredRange,
    completedMonthCount: monthlyResult.completedMonthCount },
});

test("Cash flow exposes all three periods and defaults to six completed months", () => {
  assert.deepEqual(cashFlowPeriods.map((period) => cashFlowQuery(period, clock).query.period), [3, 6, 12]);
  assert.deepEqual(cashFlowQuery(defaultCashFlowPeriod, clock).query, { period: 6 });
});

test("Cash flow selects incomplete actuals by default and retains an eligible inspected month by key", () => {
  const june = point("2026-06", "6.00", "6.00", "0.00");
  assert.equal(inspectedCashFlowMonth([june, november, december]), december);
  assert.equal(inspectedCashFlowMonth([june, november, december], november.month), november);
  assert.equal(inspectedCashFlowMonth([november, december], november.month), november);
  assert.equal(inspectedCashFlowMonth([november, december], june.month), december);
  assert.equal(inspectedCashFlowMonth([june, november]), november);
  assert.equal(inspectedCashFlowMonth([], november.month), undefined);
  const january = point("2027-01", "0.00", "0.00", "0.00", true);
  const formerlyCurrent = { ...december, isCurrentMonth: false };
  const initiallyInspected = inspectedCashFlowMonth([november, december]).month;
  assert.equal(inspectedCashFlowMonth([november, formerlyCurrent, january], initiallyInspected), formerlyCurrent);
  assert.deepEqual(cashFlowTransactionFilters(november), { month: november.month });
  assert.deepEqual(cashFlowTransactionFilters(december), { month: december.month });
});

test("Cash flow inspection uses exact server amounts and preserves signed, zero and unavailable results", () => {
  const zero = point("2026-10", "0.00", "0.00", "0.00");
  const result = { ...emptyResult, months: [zero, november, december], completedMonthCount: 2,
    typicalMonthlyResult: "-0.01", breakEvenGap: "0.01", negativeMonthCount: 1, breakEvenMonthCount: 1 };
  const data = payload(6, result, { startMonth: "2026-10", endMonth: "2026-11" });
  const view = cashFlowPresentation(data);
  assert.notEqual(view.requestedRange, view.coveredRange);
  assert.deepEqual(view.typical, { label: "-$0.01", tone: "destructive" });
  assert.equal(view.gap, "$0.01");
  assert.equal(view.points.length, 3);
  assert.deepEqual(view.points[0].exact[2], { label: "Net result", value: "$0.00", tone: "foreground" });
  assert.deepEqual(view.points[1].exact.map(({ value }) => value), ["$9,007,199,254,740,993.01", "$9,007,199,254,740,993.02", "-$0.01"]);
  assert.equal(view.points[1].values[0], view.points[1].values[1]); // Geometry cannot encode this cent difference.
  assert.equal(view.points[2].exact[2].value, "+$0.16");
  assert.equal(view.points[2].incomplete, true);
  assert.equal(view.points[1].incomplete, false);
  const even = cashFlowPresentation(payload(6, { ...result, typicalMonthlyResult: "0.00", breakEvenGap: "0.00" }));
  assert.deepEqual(even.typical, { label: "$0.00", tone: "foreground" });
  assert.equal(even.gap, null);
  assert.equal(cashFlowPresentation(payload()).typical, null);
  const onlyCurrent = cashFlowPresentation(payload(6, { ...emptyResult, months: [december] }));
  assert.equal(onlyCurrent.typical, null);
  assert.equal(onlyCurrent.coveredRange, null);
  assert.equal(onlyCurrent.points[0].incomplete, true);
});

test("a dense thirteen-point plot reduces labels while every month remains separately selectable", () => {
  const left = 60;
  const right = 260;
  const centers = Array.from({ length: 13 }, (_, i) => chartPointX(i, left, right, 13));
  const ticks = chartTicks(centers, Array(13).fill(28), 300);
  assert.deepEqual(ticks.map(({ index }) => index), [0, 2, 4, 6, 8, 10, 12]);
  for (let i = 0; i < 13; i++) {
    assert.equal(chartIndexAt(centers[i], left, right, 13), i);
  }
});

test("cash flow markers fill completed points, hollow incomplete points, and preserve both shapes at an exact overlap", () => {
  assert.deepEqual(cashFlowMarkerOrder, [1, 0]);
  for (const selected of [false, true]) {
    for (const incomplete of [false, true]) {
      const diamond = cashFlowMarkerStyle(1, selected, incomplete, "spending", "surface");
      const circle = cashFlowMarkerStyle(0, selected, incomplete, "income", "surface");
      assert.equal(diamond.fill, incomplete ? "surface" : "spending");
      assert.equal(circle.fill, incomplete ? "surface" : "income");
      assert.equal(diamond.stroke, "spending");
      assert.equal(circle.stroke, incomplete ? "income" : "surface");
      assert.ok(diamond.radius / Math.SQRT2 > circle.radius + circle.strokeWidth / 2);
    }
  }
});

test("ordinary Cash flow markers follow the visible ticks while isolated, incomplete, and selected points keep their own markers", () => {
  const labeled = new Set([0, 2, 4, 6]);
  const selected = 2;
  const ordinary = showLineMarker(false, false, 40, 60);
  const isolated = showLineMarker(false, false, null, null);
  const incomplete = showLineMarker(false, true, 40, 60);
  assert.equal(showCashFlowTickMarker(0, selected, ordinary, labeled), true);
  assert.equal(showCashFlowTickMarker(1, selected, ordinary, labeled), false);
  assert.equal(showCashFlowTickMarker(3, selected, isolated, labeled), true);
  assert.equal(showCashFlowTickMarker(5, selected, incomplete, labeled), true);
  // The selected marker is drawn by the inspection path, without a duplicate at its tick.
  assert.equal(showCashFlowTickMarker(2, selected, isolated, labeled), false);
});

test("Cash flow rejects an unexpected selection or account clock and partitions account-local query keys", (t) => {
  const nextClock = { ...clock, localDate: "2027-01-01", currentMonth: "2027-01" };
  const previous = cashFlowQuery("6", clock);
  const recheck = t.mock.fn();
  assert.notDeepEqual(previous.key, cashFlowQuery("6", nextClock).key);
  assert.notDeepEqual(previous.key, cashFlowQuery("6", { ...clock, timeZone: "UTC" }).key);
  assert.throws(() => matchCashFlowResponse(payload(3), previous.query, clock, recheck), { code: "INVALID_RESPONSE" });
  assert.equal(recheck.mock.callCount(), 0);
  assert.throws(() => matchCashFlowResponse(payload(), previous.query, nextClock, recheck), { code: "INVALID_RESPONSE" });
  assert.throws(() => matchCashFlowResponse(payload(), previous.query, { ...clock, currency: "EUR" }, recheck), { code: "INVALID_RESPONSE" });
  assert.equal(recheck.mock.callCount(), 2);
  const data = { ...payload(), ...nextClock };
  assert.equal(matchCashFlowResponse(data, previous.query, nextClock, recheck), data);
});

test("changing period aborts a pending Cash flow request and cannot replace the new result", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const previous = cashFlowQuery("6", clock);
  const next = cashFlowQuery("12", clock);
  let release, oldSignal, resolveVerified;
  const verified = new Promise((resolve) => { resolveVerified = resolve; });
  const late = new Promise((resolve) => { release = resolve; });
  const observer = new QueryObserver(cache, { queryKey: previous.key, queryFn: ({ signal }) => {
    oldSignal = signal;
    return late;
  } });
  const unsubscribe = observer.subscribe((result) => {
    if (result.data) resolveVerified(result.data);
  });
  try {
    const intended = payload(12);
    observer.setOptions({ queryKey: next.key, queryFn: async () => intended });
    assert.equal(observer.getCurrentResult().data, undefined);
    assert.equal(oldSignal.aborted, true);
    release(payload());
    assert.equal(await verified, intended);
    assert.equal(cache.getQueryData(previous.key), undefined);
  } finally {
    unsubscribe();
    cache.clear();
  }
});
