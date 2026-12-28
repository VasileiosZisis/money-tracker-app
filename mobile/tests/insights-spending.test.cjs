const assert = require("node:assert/strict");
const { test } = require("node:test");
const { QueryClient, QueryObserver } = require("@tanstack/react-query");
const { cashFlowQuery, inspectedCashFlowMonth, matchCashFlowResponse, sameInsightsPeriod } =
  require("../src/finance/insights-cash-flow.ts");
const { categoryComparison, categoryTrendFilters, categoryTrendPoint, consistencyGeometry, formatInsightMoney, formatInsightNet } =
  require("../src/finance/insights-spending.ts");
const { chartPointBounds, chartIndexAt } = require("../src/components/chart-geometry.ts");

const clock = { currency: "USD", localDate: "2026-12-28", currentMonth: "2026-12", timeZone: "Europe/Chisinau" };

test("statistics format at web currency precision using exact fractional and scientific decimal strings", () => {
  assert.equal(formatInsightMoney("1447.625", "USD", "en-US"), "$1,447.63");
  assert.equal(formatInsightMoney("9.995", "USD", "en-US"), "$10.00");
  assert.equal(formatInsightMoney("9007199254740993.095", "USD", "en-US"), "$9,007,199,254,740,993.10");
  assert.equal(formatInsightMoney("2.5e-2", "USD", "en-US"), "$0.03");
  assert.equal(formatInsightMoney("1e-7", "USD", "en-US"), "$0.00");
  assert.equal(formatInsightMoney("1e+21", "USD", "en-US"), "$1,000,000,000,000,000,000,000.00");
  assert.equal(formatInsightMoney("1.5", "JPY", "ja-JP"), "￥2");
});

test("nonzero category net below the currency display unit stays distinct from a real zero", () => {
  const unit = formatInsightMoney("1", "JPY");
  assert.equal(formatInsightNet("0.01", "JPY"), "+<" + unit);
  assert.equal(formatInsightNet("-0.01", "JPY"), "−<" + unit);
  assert.equal(formatInsightNet("0.00", "JPY"), formatInsightMoney("0", "JPY"));
  assert.equal(formatInsightNet("-0.00", "JPY"), formatInsightMoney("0", "JPY"));
});

test("independent statistical ranges place equal and zero endpoints and preserve relative chart geometry", () => {
  assert.deepEqual(consistencyGeometry({ minimum: "0", maximum: "0", lowerQuartile: "0", upperQuartile: "0", typical: "0" }),
    { collapsed: true, middleStart: 50, middleEnd: 50, median: 50 });
  assert.deepEqual(consistencyGeometry({ minimum: "7", maximum: "7", lowerQuartile: "7", upperQuartile: "7", typical: "7" }),
    { collapsed: true, middleStart: 50, middleEnd: 50, median: 50 });
  assert.deepEqual(consistencyGeometry({ minimum: "1e2", maximum: "300", lowerQuartile: "150", upperQuartile: "250", typical: "200" }),
    { collapsed: false, middleStart: 25, middleEnd: 75, median: 50 });
});

test("category bars stay clear of both axes and every dense month remains touch-selectable", () => {
  const left = 60;
  const right = 240;
  const count = 13;
  const { pointLeft, pointRight, barWidth } = chartPointBounds(left, right, count, true);
  assert.ok(pointLeft - barWidth / 2 >= left + 1);
  assert.ok(pointRight + barWidth / 2 <= right - 1);
  for (let index = 0; index < count; index++) {
    const center = pointLeft + index * (pointRight - pointLeft) / (count - 1);
    assert.equal(chartIndexAt(center, pointLeft, pointRight, count), index);
  }
  assert.deepEqual(chartPointBounds(left, right, count, false), { pointLeft: left, pointRight: right, barWidth: 0 });
});

test("trend inspection and drill preserve zeros, incomplete flags, signed results and exact category filters", () => {
  const zero = { month: "2026-11", categorySpending: "0.00", totalExpenses: "100.25", actualNet: "-1.50", isCurrentMonth: false };
  const current = { ...zero, month: "2026-12", actualNet: "0.05", isCurrentMonth: true };
  assert.equal(inspectedCashFlowMonth([zero, current], "2026-11"), zero);
  assert.equal(inspectedCashFlowMonth([current], "2026-11"), current);
  assert.deepEqual(categoryTrendPoint(zero, "USD").exact.map(({ value }) => value), ["$0.00", "$100.25", "-$1.50"]);
  assert.equal(categoryTrendPoint(current, "USD").incomplete, true);
  assert.equal(categoryTrendPoint(current, "USD").exact[2].value, "+$0.05");
  assert.deepEqual(categoryTrendFilters(zero.month, "owned-category"), { month: "2026-11", type: "EXPENSE", categoryId: "owned-category" });
  assert.equal(categoryComparison(null, "USD").value, null);
  assert.equal(categoryComparison("0.00", "USD").description, "Equal to typical spending");
  assert.equal(categoryComparison("-0.01", "USD").description, "Below typical spending");
  assert.equal(categoryComparison("0.01", "USD").description, "Above typical spending");
  assert.equal(categoryComparison("0.01", "JPY").description, "Above typical spending");
  assert.equal(categoryComparison("-0.01", "JPY").description, "Below typical spending");
  assert.equal(categoryComparison("0.00", "JPY").description, "Equal to typical spending");
});

test("category responses normalize missing selections and cannot replace another requested category", () => {
  const request = cashFlowQuery("6", clock, "archived");
  const payload = (selectedCategoryId) => ({ ...clock, selection: { period: 6, selectedCategoryId } });
  assert.equal(matchCashFlowResponse(payload(null), request.query, clock, () => {}).selection.selectedCategoryId, null);
  assert.throws(() => matchCashFlowResponse(payload("other"), request.query, clock, () => {}), { code: "INVALID_RESPONSE" });
  assert.equal(sameInsightsPeriod(request.key, cashFlowQuery("6", clock, "other").key), true);
  assert.equal(sameInsightsPeriod(request.key, cashFlowQuery("3", clock, "other").key), false);
  assert.equal(sameInsightsPeriod(request.key, cashFlowQuery("6", { ...clock, localDate: "2026-12-29" }, "other").key), false);
});

test("rapid category and period changes cancel superseded reads", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const options = [cashFlowQuery("6", clock, "first"), cashFlowQuery("6", clock, "second"), cashFlowQuery("12", clock, "second")];
  const signals = [];
  const release = [];
  const request = ({ key, query }) => ({ queryKey: key, queryFn: ({ signal }) => new Promise((resolve) => {
    signals.push(signal);
    release.push(() => resolve(query));
  }) });
  const observer = new QueryObserver(cache, request(options[0]));
  const unsubscribe = observer.subscribe(() => {});
  try {
    observer.setOptions(request(options[1]));
    observer.setOptions(request(options[2]));
    assert.deepEqual(signals.map(({ aborted }) => aborted), [true, true, false]);
    release.forEach((resolve) => resolve());
    await observer.refetch();
    assert.deepEqual(observer.getCurrentResult().data, options[2].query);
  } finally {
    unsubscribe();
    cache.clear();
  }
});
