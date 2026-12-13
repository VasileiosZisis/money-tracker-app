const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { trackHeader, visibleHeader } = require("../src/components/scroll-direction.ts");
const { amountWithInspectionBreaks, intactAmountWidth, isNumericDisplay, needsAmountInspection, stackFinancialRow } = require("../src/components/amount-layout.ts");
const { segmentsStack, selectorPairWidths } = require("../src/components/control-layout.ts");
const { addDiameter, addTop, drawerEdgeHitSlop, fittedNotch, settleDrawer } = require("../src/components/shell-geometry.ts");
const { chartAxis, chartIndexAt, chartLabelIndices, showLineMarker } = require("../src/components/chart-geometry.ts");
const { accountCalendar } = require("../src/finance/calendar-context.ts");
const { createPreferencePersistence } = require("../src/theme/preference-persistence.ts");
const { currentMonth, records } = require("../src/design-preview/fixtures.ts");
const {
  changeFilters, cleanFilters, completeFixtureTransaction, handlePlan, historyRows, holdFixtureTransaction,
  makePreview, positiveAmount, removeTransaction, saveClassification, undoPlan,
  fixturePlanStatus, fixtureSaveNotice, normalizeFixtureClassification, previewLocalDate,
} = require("../src/design-preview/preview-model.ts");
const { checkSampleMapping, previewSampleRows, suggested } = require("../src/design-preview/sample-import.ts");
const { normalizeClassificationName } = require("../../lib/categories/name-normalization.ts");
const { createExpenseRecovery, emptyExpense, matchesHistoryView } = require("../src/finance/expense-draft.ts");

test("scroll chrome ignores jitter and short content, and reveals before returning to the top", () => {
  let state = trackHeader(visibleHeader, 15, 400);
  assert.equal(state.hidden, false);
  state = trackHeader(state, 29, 400);
  assert.equal(state.hidden, true);
  state = trackHeader(state, 25, 400);
  assert.equal(state.hidden, true);
  state = trackHeader(state, 15, 400);
  assert.equal(state.hidden, false);
  assert.deepEqual(trackHeader(state, 42, 18), visibleHeader);
  assert.deepEqual(trackHeader(state, -7, 400), visibleHeader);
});

test("scroll chrome accumulates slow motion and ignores end overscroll until reversal", () => {
  let state = visibleHeader;
  for (let offset = 1; offset <= 400; offset += 1) state = trackHeader(state, offset, 400);
  assert.equal(state.hidden, true);
  assert.deepEqual(trackHeader(state, 405, 400), state);
  for (let offset = 399; offset > 385; offset -= 1) state = trackHeader(state, offset, 400);
  assert.deepEqual([state.hidden, state.offset], [false, 386]);
});

test("notch uses the same center as Add and drawer settling respects cancellation and system Back edge", () => {
  for (const width of [320, 393, 430]) {
    const notch = fittedNotch(width);
    assert.equal(notch.center, width / 2);
    assert.equal(notch.centerY, addTop + addDiameter / 2);
    assert.equal(notch.radius - addDiameter / 2, 6);
  }
  assert.deepEqual(drawerEdgeHitSlop(true), { left: -14, width: 24 });
  assert.deepEqual(drawerEdgeHitSlop(false), { left: 0, width: 38 });
  assert.equal(settleDrawer(false, 0.75, 1200, true), false);
  assert.equal(settleDrawer(true, 0.2, -1200, true), true);
  assert.equal(settleDrawer(false, 0.2, 0, false), false);
  assert.equal(settleDrawer(false, 0.45, 0, false), true);
  assert.equal(settleDrawer(true, 0.2, 0, false), false);
});

test("account calendar counts days after today and planning uses the same rollover", () => {
  const ny = previewLocalDate("America/New_York");
  const chisinau = previewLocalDate("Europe/Chisinau");
  assert.deepEqual([ny, chisinau], ["2026-12-10", "2026-12-11"]);
  assert.deepEqual(accountCalendar(ny, "en-US"), { monthName: "Dec 2026", daysLeft: 21, daysLabel: "21 days left" });
  assert.equal(accountCalendar(chisinau, "en-US").daysLeft, 20);
  assert.equal(accountCalendar("2024-02-28").daysLabel, "1 day left");
  assert.equal(accountCalendar("2024-02-29").daysLeft, 0);
  assert.equal(accountCalendar("2100-02-29"), undefined);
  assert.equal(accountCalendar("2027-01-01").daysLeft, 30);
  assert.equal(accountCalendar(undefined), undefined);
  assert.equal(fixturePlanStatus("2026-12", "10", ny), "Due today");
  assert.equal(fixturePlanStatus("2026-12", "10", chisinau), "Overdue");
  assert.equal(fixturePlanStatus("2026-12", "12", chisinau), "Upcoming");
  assert.equal(fixturePlanStatus("2026-11", "28", ny), "Passed");
});

test("financial row width accounts for signs, long currencies and increased text scale", () => {
  const max = "−US$999,999,999,999.99";
  assert.equal(isNumericDisplay(max), true);
  assert.equal(isNumericDisplay("Unavailable"), false);
  assert.equal(stackFinancialRow(max, "A long category name", 225, 1.45), true);
  assert.equal(stackFinancialRow("$10.00", "Rent", 270, 1), false);
  assert.ok(intactAmountWidth(max, 16, 1.45) > intactAmountWidth(max, 16, 1));
});

test("amount inspection requires actual overflow after responsive row spacing", () => {
  const usd = 297;
  assert.equal(needsAmountInspection(undefined, 290), false);
  assert.equal(needsAmountInspection(usd, 0), false);
  assert.equal(needsAmountInspection(usd, 290), true);
  assert.equal(needsAmountInspection(usd, 297), false);
  assert.equal(needsAmountInspection(usd, 309), false);
  assert.equal(needsAmountInspection(310, 309), true);
  assert.equal(needsAmountInspection(56, 290), false);
});

test("amount sheet break opportunities preserve complete decimal groups across currency formats", () => {
  const usd = "−US$999,999,999,999.99";
  assert.equal(amountWithInspectionBreaks(usd), "−US$999,\u200b999,\u200b999,\u200b999.99");
  const french = "-999\u00a0999\u00a0999\u00a0999,99\u00a0$\u00a0US";
  assert.equal(amountWithInspectionBreaks(french), "-999\u00a0\u200b999\u00a0\u200b999\u00a0\u200b999,99\u00a0$\u00a0US");
  const arabic = "\u200f٩٩٩٬٩٩٩٬٩٩٩٬٩٩٩٫٩٩\u00a0ج.م.\u200f";
  assert.equal(amountWithInspectionBreaks(arabic).replaceAll("\u200b", ""), arabic);
  assert.match(amountWithInspectionBreaks(arabic), /٬\u200b٩٩٩٫٩٩/u);
  assert.equal(amountWithInspectionBreaks("$42.50"), "$42.50");
});

test("classification selectors reserve more width for subcategories and stack with long or scaled labels", () => {
  const normal = [100, 120];
  const widths = selectorPairWidths(normal, 329, 1);
  assert.ok(widths[1] > widths[0]);
  assert.ok(widths[0] + widths[1] + 8 <= 329);
  assert.deepEqual(selectorPairWidths(normal, 300, 1), [136, 156]);
  assert.equal(selectorPairWidths(normal, 299, 1), null);
  assert.equal(selectorPairWidths(normal, 275, 1), null);
  assert.equal(selectorPairWidths(normal, 329, 1.45), null);
  assert.equal(selectorPairWidths([100, 182], 329, 1), null);
});

test("segmented controls stack when scaled words or icons cannot fit equal-width buttons", () => {
  assert.equal(segmentsStack([20, 54, 60], 3, 329, false), false);
  assert.equal(segmentsStack([34, 79, 87], 3, 274, false), true);
  assert.equal(segmentsStack([49, 45, 37], 3, 234, true), true);
});

test("line markers show inspected, incomplete and isolated observations only", () => {
  assert.equal(showLineMarker(false, false, 3, 5), false);
  assert.equal(showLineMarker(false, false, undefined, 5), false);
  assert.equal(showLineMarker(true, false, 3, 5), true);
  assert.equal(showLineMarker(false, true, 3, undefined), true);
  assert.equal(showLineMarker(false, false, undefined, null), true);
  assert.equal(showLineMarker(false, false, NaN, 0), false);
});

test("charts handle flat, empty, zero-crossing, and sparse series without losing selection", () => {
  for (const values of [[], [0], [100, 100], [-50], [NaN, Infinity]]) {
    const axis = chartAxis(values);
    assert.ok(axis.high > axis.low && axis.ticks.every(Number.isFinite));
  }
  assert.ok(chartAxis([-91, 33]).ticks.includes(0));
  assert.ok(chartAxis([850, 900]).low > 0);
  assert.ok(chartAxis([-900, -850]).high < 0);
  assert.ok(chartAxis([850, 900], true).ticks.includes(0));
  assert.ok(chartAxis([-900, -850], true).ticks.includes(0));
  assert.deepEqual(chartLabelIndices(1, 200, 80), [0]);
  assert.deepEqual(chartLabelIndices(24, 240, 80), [0, 8, 15, 23]);
  assert.deepEqual([chartIndexAt(-5, 50, 250, 13), chartIndexAt(150, 50, 250, 13), chartIndexAt(500, 50, 250, 13)], [0, 6, 12]);
});

test("a late appearance read cannot override an immediate choice and writes finish in order", async () => {
  let finishRead;
  let finishFirstWrite;
  const applied = [];
  const written = [];
  const storage = createPreferencePersistence(() => new Promise((resolve) => { finishRead = resolve; }), async (choice) => {
    written.push(choice);
    if (choice === "Light") await new Promise((resolve) => { finishFirstWrite = resolve; });
  });
  const cancel = storage.restore((choice) => applied.push(choice));
  void storage.save("Light");
  const last = storage.save("Dark");
  finishRead("System");
  await Promise.resolve();
  assert.deepEqual(applied, []);
  assert.deepEqual(written, ["Light"]);
  finishFirstWrite();
  await last;
  assert.deepEqual(written, ["Light", "Dark"]);
  cancel();
});

test("history filters cascade, preserve independent subcategory and include archived history", () => {
  const withSubcategory = changeFilters(cleanFilters, "subcategory", "hotels");
  assert.deepEqual(historyRows(records, currentMonth, withSubcategory).map(({ id }) => id), ["t6"]);
  assert.deepEqual(changeFilters(withSubcategory, "category", "food"), { ...cleanFilters, category: "food" });
  assert.deepEqual(changeFilters({ ...withSubcategory, category: "travel" }, "type", "Income"), { ...cleanFilters, type: "Income" });
  assert.deepEqual(historyRows(records, currentMonth, { ...cleanFilters, type: "Income" }).map(({ id }) => id), ["t4", "t7"]);
  assert.equal(historyRows(records, "2024-12", cleanFilters).length, 0);
});

test("staged subcategory removal preserves the category on records and plans", () => {
  const source = makePreview();
  const home = source.classifications.find(({ id }) => id === "home");
  const next = saveClassification(source, { ...home, children: [] });
  assert.equal(next.records.find(({ id }) => id === "t5").category, "home");
  assert.equal(next.records.find(({ id }) => id === "t5").subcategory, undefined);
  assert.equal(next.templates.find(({ id }) => id === "p2").subcategory, undefined);
  assert.equal(makePreview().records.find(({ id }) => id === "t5").subcategory, "rent");
});

test("handling and undo distinguish created, linked and skipped transactions", () => {
  const initial = makePreview();
  const key = `${currentMonth}/p1`;
  const added = { ...records[0], id: "simulated" };
  const generated = handlePlan(initial, key, "Generated", added);
  assert.equal(generated.records.length, initial.records.length + 1);
  assert.equal(handlePlan(generated, key, "Generated", { ...added, id: "second-tap" }), generated);
  assert.equal(undoPlan(generated, key).records.length, initial.records.length);
  const linked = handlePlan(initial, key, "Linked", records[0]);
  assert.equal(handlePlan(linked, `${currentMonth}/p3`, "Linked", records[0]), linked);
  assert.equal(undoPlan(linked, key).records, initial.records);
  const skipped = handlePlan(initial, key, "Skipped");
  assert.equal(undoPlan(skipped, key).occurrences[key], undefined);
  assert.equal(removeTransaction(linked, records[0].id).occurrences[key], undefined);
});

test("native fixture classification normalization matches the web for acronyms, whitespace and Unicode", () => {
  for (const name of [" IRS filing ", "Food  & Groceries", "🍏 apples", "  červené víno ", " café USA "]) {
    assert.equal(normalizeFixtureClassification(name), normalizeClassificationName(name));
  }
});

test("CSV sample renders the mapped amount and optional fields, and flags invalid input", () => {
  assert.equal(checkSampleMapping(suggested), true);
  assert.equal(checkSampleMapping({ ...suggested, amount: "Day" }), false);
  assert.equal(checkSampleMapping({ ...suggested, amount: "" }), false);
  const [valid, invalid] = previewSampleRows({ ...suggested, amount: "Subtotal", source: "", subcategory: "" });
  assert.equal(valid.amount, "23.00");
  assert.equal(valid.source, undefined);
  assert.equal(valid.inputSubcategory, "");
  assert.deepEqual(valid.issues, []);
  assert.match(invalid.issues.join(" "), /valid date/);
});

test("preview amount entry preserves exact decimal strings and rejects ambiguous input", () => {
  assert.equal(positiveAmount("0,01"), "0.01");
  assert.equal(positiveAmount("999999999999.9"), "999999999999.90");
  for (const input of ["0", "-1", "1.000", "1,000.00", "1000000000000", "1e2"]) assert.equal(positiveAmount(input), null);
});

test("the live in-memory expense draft survives reopening within one scope and stays outside the next", () => {
  const first = createExpenseRecovery({});
  const exact = { ...emptyExpense, amount: "12.50", localDate: "2026-12-10", categoryId: "category" };
  first.write(exact);
  assert.deepEqual(first.read(), exact);
  assert.equal(createExpenseRecovery({}).read(), undefined);
  first.write();
  assert.equal(first.read(), undefined);
});

test("a fictional interrupted save survives workspace transitions and blocks replacement or changed retry", () => {
  const initial = makePreview();
  const draft = { ...records[0], id: "", amount: "12.50" };
  const interrupted = holdFixtureTransaction(initial, draft);
  assert.equal(holdFixtureTransaction(interrupted, { ...draft, amount: "15.00" }), interrupted);
  assert.equal(completeFixtureTransaction(interrupted, draft, "replacement", false), interrupted);
  assert.equal(completeFixtureTransaction(interrupted, { ...draft, amount: "13.00" }, "retry", true), interrupted);
  const recovered = completeFixtureTransaction(interrupted, draft, "retry", true);
  assert.equal(recovered.pending, undefined);
  assert.equal(recovered.records.filter(({ id }) => id === "retry").length, 1);
  assert.equal(completeFixtureTransaction(recovered, draft, "retry-again", true), recovered);
});

test("unresolved drafts protect their links and still allow an exact retry", () => {
  const initial = makePreview();
  const draft = { ...initial.records.find(({ id }) => id === "t5"), amount: "1681.00" };
  const pending = holdFixtureTransaction(initial, draft);
  const home = initial.classifications.find(({ id }) => id === "home");
  assert.equal(saveClassification(pending, { ...home, children: [] }), pending);
  assert.notEqual(saveClassification(pending, { ...home, children: home.children.filter(({ id }) => id === "rent") }), pending);
  assert.equal(removeTransaction(pending, "t5"), pending);
  assert.notEqual(removeTransaction(pending, "t1"), pending);
  const key = `${currentMonth}/p2`;
  assert.equal(undoPlan(pending, key), pending);
  const recovered = completeFixtureTransaction(pending, draft, "t5", true);
  assert.equal(recovered.records.find(({ id }) => id === "t5").amount, "1681.00");
  assert.equal(undoPlan(recovered, key).records.some(({ id }) => id === "t5"), false);
});

test("saving outside a retained historical or filtered view gives a corresponding notice", () => {
  const row = records[0];
  assert.match(fixtureSaveNotice(row, { month: "2026-11", filters: cleanFilters }), /different month/);
  assert.match(fixtureSaveNotice(row, { month: currentMonth, filters: { ...cleanFilters, type: "Income" } }), /outside the current filters/);
  assert.equal(fixtureSaveNotice(row, { month: currentMonth, filters: cleanFilters }), "Fictional transaction saved.");
  const saved = { type: "EXPENSE", localDate: "2026-12-01", categoryId: "groceries", subcategoryId: "market" };
  const noSubcategoryView = { month: "2026-12", type: "EXPENSE", categoryId: "groceries", withoutSubcategory: "true" };
  assert.equal(matchesHistoryView(saved, noSubcategoryView), false);
  assert.equal(matchesHistoryView({ ...saved, subcategoryId: null }, noSubcategoryView), true);
  assert.equal(matchesHistoryView(saved, { month: "2026-12", categoryId: "groceries" }), true);
});

test("the release and unflagged development builds deny the preview gate", () => {
  global.__DEV__ = false;
  const { previewIsAvailable, designPreviewEnabled } = require("../src/design-preview/enabled.ts");
  assert.equal(designPreviewEnabled, false);
  assert.equal(previewIsAvailable(false, "1"), false);
  assert.equal(previewIsAvailable(true), false);
  assert.equal(previewIsAvailable(true, "true"), false);
  assert.equal(previewIsAvailable(true, "1"), true);
  delete global.__DEV__;
});

test("preview source imports no authenticated services, storage, file APIs or query cache", () => {
  const directory = path.dirname(require.resolve("../src/design-preview/enabled.ts"));
  for (const file of readdirSync(directory)) {
    const source = readFileSync(path.join(directory, file), "utf8");
    assert.doesNotMatch(source, /@\/auth\/|account-session|finance-context|react-query|SecureStore|AsyncStorage|FileSystem|DocumentPicker|\bfetch\(/, file);
  }
  const route = readFileSync(path.join(directory, "../app/design-preview.tsx"), "utf8");
  assert.match(route, /if \(__DEV__ && designPreviewEnabled\)[\s\S]+require\("@\/design-preview\/design-preview"\)/);
  const root = readFileSync(path.join(directory, "../app/_layout.tsx"), "utf8");
  assert.match(root, /designPreviewEnabled \? <RootStack \/> : <AccountGateProvider>/);
});
