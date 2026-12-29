const assert = require("node:assert/strict");
const { test } = require("node:test");
const { QueryClient, QueryObserver } = require("@tanstack/react-query");
const { cashFlowQuery, matchCashFlowResponse, sameInsightsClock, sameInsightsPeriod, sameInsightsComparison } =
  require("../src/finance/insights-cash-flow.ts");
const { divergingWidths, driverPairOptions, pairedWidths, settledDriverPair, unusualTransactionsFilters } =
  require("../src/finance/insights-changes.ts");
const { formatExactInsightMoney, formatInsightPercent, insightDecimalSign } = require("../src/finance/insights-spending.ts");
const { chartAxis, chartIndexAt, chartPointBounds, chartPointX, chartTicks, selectedChartMarkerExtent } =
  require("../src/components/chart-geometry.ts");

const clock = { currency: "USD", localDate: "2027-01-02", currentMonth: "2027-01", timeZone: "Europe/Chisinau" };
const pair = "2026-10";
const drivers = (window, selectedTargetMonth = null, availableWindows = [1, 3, 6], availableTargetMonths = ["2026-12", pair]) =>
  ({ window, selectedTargetMonth, availableWindows, availableTargetMonths });
const payload = (request, comparison) => ({
  ...clock, drivers: comparison,
  selection: { period: request.period, selectedCategoryId: request.categoryId ?? null,
    changeWindow: comparison.window, changeMonth: comparison.selectedTargetMonth },
});

test("comparison controls preserve the shared period and isolated category, and omit pairs for longer windows", () => {
  const request = (window, remembered) => cashFlowQuery("12", clock, "archived", window, remembered);
  assert.deepEqual(request(1, pair).query, { period: 12, categoryId: "archived", changeWindow: 1, changeMonth: pair });
  assert.deepEqual(request(3, pair).query, { period: 12, categoryId: "archived", changeWindow: 3 });
  assert.deepEqual(request(6, pair).query, { period: 12, categoryId: "archived", changeWindow: 6 });
  assert.deepEqual(request(6, pair).key, request(6, "2026-12").key);
  assert.equal(sameInsightsPeriod(request(1, pair).key, request(6, pair).key), true);
  assert.equal(sameInsightsComparison(request(1, pair).key, request(1, "2026-12").key), false);
  assert.equal(sameInsightsComparison(request(1, pair).key, cashFlowQuery("3", clock, undefined, 1, pair).key), true);
  assert.equal(sameInsightsClock(request(1, pair).key, request(6, pair).key), true);
  assert.equal(sameInsightsClock(request(1, pair).key, cashFlowQuery("12", { ...clock, localDate: "2027-02-01" }).key), false);
});

test("pair choices keep server order and the latest default, and remember only eligible historical choices", () => {
  const months = ["2026-12", "2026-11", pair, "2026-09", "2026-08", "2026-07", "2026-06",
    "2026-05", "2026-04", "2026-03", "2026-02", "2026-01"];
  const options = driverPairOptions(months, "en-US");
  assert.deepEqual(options.map(({ id }) => id), months.slice(0, 11));
  assert.equal(options[0].label, "December 2026");
  assert.equal(options[2].detail, "Compared with September 2026");
  assert.equal(settledDriverPair(drivers(1, "2026-12")), options[0].id);
  const chosen = settledDriverPair(drivers(1, pair));
  const retained = settledDriverPair(drivers(6), chosen);
  assert.equal(retained, pair);
  assert.equal(cashFlowQuery("6", clock, undefined, 1, retained).query.changeMonth, pair);
  assert.equal(settledDriverPair(drivers(1, "2026-12", [1], ["2026-12"]), pair), "2026-12");
  assert.equal(settledDriverPair(drivers(3, null, [1, 3], ["2026-12"]), pair), undefined);
});

test("Drivers accepts canonical fallback and rejects a different available comparison or pair", () => {
  const request = cashFlowQuery("6", clock, undefined, 6).query;
  const fallback = payload(request, drivers(3, null, [1, 3]));
  assert.equal(matchCashFlowResponse(fallback, request, clock, () => {}), fallback);
  const empty = payload(request, drivers(null, null, [], []));
  assert.equal(matchCashFlowResponse(empty, request, clock, () => {}), empty);
  assert.throws(() => matchCashFlowResponse(payload(request, drivers(3)), request, clock, () => {}), { code: "INVALID_RESPONSE" });
  const historical = cashFlowQuery("6", clock, undefined, 1, pair).query;
  assert.throws(() => matchCashFlowResponse(payload(historical, drivers(1, "2026-12")), historical, clock, () => {}),
    { code: "INVALID_RESPONSE" });
  const normalized = payload(historical, drivers(1, "2026-12", [1], ["2026-12"]));
  assert.equal(matchCashFlowResponse(normalized, historical, clock, () => {}), normalized);
});

test("superseded comparison reads abort and cannot update the selected pair", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const previous = cashFlowQuery("6", clock, undefined, 1, pair);
  const next = cashFlowQuery("6", clock, undefined, 1, "2026-12");
  let release, signalUsed;
  const observer = new QueryObserver(cache, { queryKey: previous.key, queryFn: ({ signal }) => {
    signalUsed = signal;
    return new Promise((resolve) => { release = resolve; });
  } });
  const stop = observer.subscribe(() => {});
  try {
    const intended = payload(next.query, drivers(1, "2026-12"));
    observer.setOptions({ queryKey: next.key, queryFn: async () => intended });
    assert.equal(observer.getCurrentResult().data, undefined);
    assert.equal(signalUsed.aborted, true);
    release(payload(previous.query, drivers(1, pair)));
    assert.equal((await observer.refetch()).data, intended);
    assert.equal(cache.getQueryData(previous.key), undefined);
  } finally {
    stop();
    cache.clear();
  }
});

test("signed exact money preserves sub-cent amounts in both directions and large values without floating point", () => {
  assert.equal(formatExactInsightMoney("0.0033333333333333333333", "USD", true, "en-US"), "+0.0033333333333333333333 USD");
  assert.equal(formatExactInsightMoney("-0.005", "USD", true, "en-US"), "-$0.005");
  assert.equal(formatExactInsightMoney("2.5e-5", "USD", true, "en-US"), "+$0.000025");
  assert.equal(formatExactInsightMoney("-0.000", "USD", true, "en-US"), "$0.00");
  assert.equal(formatExactInsightMoney("9007199254740993.05", "USD", true, "en-US"), "+$9,007,199,254,740,993.05");
  assert.equal(insightDecimalSign("0e-12"), 0);
  assert.equal(insightDecimalSign("-1e-12"), -1);
});

test("percentages retain negative and over-100 contributions plus tiny annual changes", () => {
  assert.equal(formatInsightPercent("130.1", "en-US"), "+130.1%");
  assert.equal(formatInsightPercent("-30.1", "en-US"), "−30.1%");
  assert.equal(formatInsightPercent("0.00000000001", "en-US"), "+<0.1%");
  assert.equal(formatInsightPercent("-0.05", "en-US"), "−0.1%");
  assert.equal(formatInsightPercent("9007199254740993.45", "en-US"), "+9007199254740993.5%");
  assert.equal(formatInsightPercent("0.0", "en-US"), "0.0%");
});

test("diverging geometry uses one scale without reordering offsetting or tied rows", () => {
  const rows = [{ change: "-0.005" }, { change: "0.005" }, { change: "0.0025" }];
  assert.deepEqual(divergingWidths(rows), [100, 100, 50]);
  assert.deepEqual(rows.map(({ change }) => insightDecimalSign(change)), [-1, 1, 1]);
  assert.deepEqual(divergingWidths([{ change: "0" }]), [0]);
  assert.deepEqual(pairedWidths("0", "0"), [0, 0]);
  assert.deepEqual(pairedWidths("250", "1000"), [25, 100]);
  const [previous, recent] = pairedWidths("123474224.01", "26612.31");
  assert.equal(previous, 100);
  assert.ok(recent > 0 && recent < 0.03);
});

test("each unusual finding opens only its canonical Transactions filters", () => {
  const month = "2026-02";
  assert.deepEqual(unusualTransactionsFilters({ month, metric: "MONTHLY_RESULT", categoryId: null }), { month });
  assert.deepEqual(unusualTransactionsFilters({ month, metric: "INCOME", categoryId: null }), { month, type: "INCOME" });
  assert.deepEqual(unusualTransactionsFilters({ month, metric: "TOTAL_EXPENSES", categoryId: null }), { month, type: "EXPENSE" });
  assert.deepEqual(unusualTransactionsFilters({ month, metric: "CATEGORY_EXPENSES", categoryId: "archived" }),
    { month, type: "EXPENSE", categoryId: "archived" });
});

test("first and last plot points clear the tick anchor and grid edges with the full selected stroke", () => {
  for (const viewport of [232, 256, 344]) {
    for (const [left, width] of [[47, 28], [99, 50]]) {
      for (const extent of [selectedChartMarkerExtent(true), selectedChartMarkerExtent(false)]) {
        const right = viewport - 18;
        const { pointLeft, pointRight } = chartPointBounds(left, right, 13, false, extent);
        assert.ok(pointLeft - extent - (left - 5) >= 6);
        assert.ok(right - pointRight - extent >= 1);
        const centers = Array.from({ length: 13 }, (_, index) => chartPointX(index, pointLeft, pointRight, 13));
        const ticks = chartTicks(centers, Array(13).fill(width), viewport);
        assert.equal(ticks.at(-1).index, 12);
        for (let i = 0; i < centers.length; i++) assert.equal(chartIndexAt(centers[i], pointLeft, pointRight, 13), i);
      }
    }
  }
  assert.ok(chartAxis([-25000, 0, 1e12], true).ticks.includes(0));
});
