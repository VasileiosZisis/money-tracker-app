const assert = require("node:assert/strict");
const { test } = require("node:test");

const now = Date.parse("2026-01-01T10:00:00Z");
const time = (offset) => new Date(now + offset).toISOString();
const profile = (currency, timeZone = "Europe/Nicosia") => ({
  currency, timeZone, hasCompletedSetup: true, setupStatus: timeZone ? "COMPLETE" : "TIME_ZONE_REQUIRED",
  localDate: timeZone ? "2026-01-01" : null, currentMonth: timeZone ? "2026-01" : null,
});
const tokens = (label) => ({
  accessToken: "ma1." + label.repeat(42) + "A",
  accessTokenExpiresAt: time(15 * 60_000),
  refreshToken: "mr1." + label.repeat(42) + "A",
  refreshTokenExpiresAt: time(86_400_000),
});
const expenseKey = "a61b84f6-22c8-4efa-b8f0-04e19d8055a0";
const expense = {
  type: "EXPENSE", amount: "12.50", localDate: "2026-01-01", categoryId: "owned",
  subcategoryId: null, source: "Bakery", note: null,
};

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test("native money formatting preserves cents, negative subunits, and large localized values", async () => {
  const { formatMoney, formatAccountDate, adjacentMonth } = await import("../src/finance/format.ts");
  assert.equal(formatMoney("-0.01", "EUR", "en-IE"), "-€0.01");
  assert.equal(formatMoney("9999999999999.99", "USD", "en-US"), "$9,999,999,999,999.99");
  assert.equal(formatMoney("9007199254740993.01", "USD", "en-US"), "$9,007,199,254,740,993.01");
  assert.equal(formatMoney("-9007199254740993.09", "INR", "en-IN"), "-₹9,00,71,99,25,47,40,993.09");
  const formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
    timeZone: "Asia/Nicosia", year: "numeric", month: "2-digit", day: "2-digit",
  });
  assert.equal(formatAccountDate(formatter, new Date("2026-03-31T20:59:59Z")), "2026-03-31");
  assert.equal(formatAccountDate(formatter, new Date("2026-03-31T21:00:00Z")), "2026-04-01");
  assert.equal(adjacentMonth("2026-01", -1), "2025-12");
});

test("financial queries share one renewal and stay hidden until the profile is verified again", async (t) => {
  const renewalStarted = deferred();
  const allowRenewal = deferred();
  const { session, api, AccountApiError } = await fixture(t);
  api.refresh.mock.mockImplementation(async () => {
    renewalStarted.resolve();
    await allowRenewal.promise;
    return tokens("b");
  });
  api.dashboard = async (access) => {
    if (access === tokens("a").accessToken) throw new AccountApiError("UNAUTHENTICATED", 401);
    return { netLeft: "10.00" };
  };
  api.categories = async (_type, access) => {
    if (access === tokens("a").accessToken) throw new AccountApiError("UNAUTHENTICATED", 401);
    return { categories: [] };
  };
  await session.start();
  await session.signIn();
  const scope = session.getFinancialScope();
  const dashboard = scope.cache.fetchQuery({ queryKey: ["finance", "dashboard"], queryFn: ({ signal }) => scope.dashboard(signal) });
  const categories = scope.cache.fetchQuery({ queryKey: ["finance", "categories"], queryFn: ({ signal }) => scope.categories(undefined, signal) });
  await renewalStarted.promise;
  assert.equal(session.getFinancialScope().ready, false);
  assert.equal(session.getFinancialScope().cache, scope.cache);
  allowRenewal.resolve();
  assert.deepEqual(await Promise.all([dashboard, categories]), [{ netLeft: "10.00" }, { categories: [] }]);
  assert.equal(api.refresh.mock.callCount(), 1);
  assert.equal(session.getFinancialScope().ready, true);

  await session.signOut();
  assert.equal(session.getFinancialScope(), null);
  assert.equal(scope.cache.getQueryData(["finance", "dashboard"]), undefined);
  await session.signIn();
  assert.notEqual(session.getFinancialScope().cache, scope.cache);
});

test("a setup change hides finance and discards cached reads", async (t) => {
  const { session, api, AccountApiError } = await fixture(t);
  await session.start();
  await session.signIn();
  const scope = session.getFinancialScope();
  scope.cache.setQueryData(["finance", "dashboard"], { netLeft: "10.00" });
  api.dashboard = async () => { throw new AccountApiError("SETUP_REQUIRED", 403); };
  api.me.mock.mockImplementation(async () => profile("EUR", null));
  await assert.rejects(scope.dashboard(), { code: "SETUP_REQUIRED" });
  assert.equal(session.getFinancialScope(), null);
  assert.equal(scope.cache.getQueryData(["finance", "dashboard"]), undefined);
});

test("a setup change during a renewal replay hides finance and clears its cache", async (t) => {
  const { session, api, AccountApiError } = await fixture(t);
  await session.start();
  await session.signIn();
  const scope = session.getFinancialScope();
  scope.cache.setQueryData(["finance", "dashboard"], { netLeft: "10.00" });
  api.dashboard = async (access) => {
    if (access === tokens("a").accessToken) throw new AccountApiError("UNAUTHENTICATED", 401);
    api.me.mock.mockImplementation(async () => profile("EUR", null));
    throw new AccountApiError("SETUP_REQUIRED", 403);
  };
  await assert.rejects(scope.dashboard(), { code: "SETUP_REQUIRED" });
  assert.equal(session.getFinancialScope(), null);
  assert.equal(scope.cache.getQueryData(["finance", "dashboard"]), undefined);
});

test("setup loss drops the pending undo command and retains its receipt effect", async (t) => {
  const pendingMutation = { key: expenseKey, operation: "plan.undo", payload: '{"operation":"plan.undo"}', undoChangesActuals: false };
  const { session, api, AccountApiError } = await fixture(t, { refreshToken: tokens("a").refreshToken, pendingMutation }, { api: {
    reconcileMutation: async () => ({ status: "recorded", id: "plan" }),
  } });
  await session.start();
  const old = session.getFinancialScope();
  api.dashboard = async () => { throw new AccountApiError("SETUP_REQUIRED", 403); };
  api.me.mock.mockImplementation(async () => profile("EUR", null));
  await assert.rejects(old.dashboard(), { code: "SETUP_REQUIRED" });
  assert.equal(session.getFinancialScope(), null);
  api.me.mock.mockImplementation(async () => profile("EUR"));
  await session.revalidate();
  const scope = session.getFinancialScope();
  assert.deepEqual(scope.pendingMutation, { key: expenseKey, operation: "plan.undo", undoChangesActuals: false });
  const key = ["finance", "insights", "fixture"];
  scope.cache.setQueryData(key, {});
  assert.equal((await scope.reconcileMutation(scope.pendingMutation)).status, "recorded");
  assert.equal(scope.cache.getQueryState(key).isInvalidated, false);
  await session.signOut();
});

test("a late financial response cannot populate the cache after a sign-out and switch", async (t) => {
  const began = deferred();
  const late = deferred();
  const { session, api } = await fixture(t);
  api.dashboard = async () => { began.resolve(); return late.promise; };
  await session.start();
  await session.signIn();
  const old = session.getFinancialScope();
  const key = ["finance", "dashboard"];
  const pending = assert.rejects(old.cache.fetchQuery({ queryKey: key, queryFn: ({ signal }) => old.dashboard(signal) }));
  await began.promise;
  await session.signOut();
  api.me.mock.mockImplementation(async () => profile("JPY"));
  await session.signIn();
  const current = session.getFinancialScope();
  late.resolve({ netLeft: "10.00" });
  await pending;
  assert.equal(current.account.currency, "JPY");
  assert.notEqual(current.cache, old.cache);
  assert.equal(current.cache.getQueryData(key), undefined);
  assert.equal(old.cache.getQueryData(key), undefined);
});

test("a late Insights read is discarded even when the next account has the exact same query key", async (t) => {
  const { cashFlowQuery } = require("../src/finance/insights-cash-flow.ts");
  const began = deferred();
  const late = deferred();
  const { session, api } = await fixture(t);
  api.insights = async () => { began.resolve(); return late.promise; };
  await session.start();
  await session.signIn();
  const old = session.getFinancialScope();
  const { key, query } = cashFlowQuery("6", old.account);
  const pending = assert.rejects(old.cache.fetchQuery({ queryKey: key, queryFn: ({ signal }) => old.insights(query, signal) }));
  await began.promise;
  await session.signOut();
  await session.signIn();
  const current = session.getFinancialScope();
  const fresh = { currency: "EUR", monthlyResult: { months: [] } };
  api.insights = async () => fresh;
  await current.cache.fetchQuery({ queryKey: key, queryFn: ({ signal }) => current.insights(query, signal) });
  late.resolve({ currency: "EUR", monthlyResult: { months: [{ totalIncome: "12.50" }] } });
  await pending;
  assert.equal(old.cache.getQueryData(key), undefined);
  assert.deepEqual(current.cache.getQueryData(key), fresh);
});

test("a late setup rejection after renewal cannot hide the next account", async (t) => {
  const replay = deferred();
  const finish = deferred();
  const { session, api, AccountApiError } = await fixture(t);
  api.dashboard = async (access) => {
    if (access === tokens("a").accessToken) throw new AccountApiError("UNAUTHENTICATED", 401);
    replay.resolve();
    await finish.promise;
    throw new AccountApiError("SETUP_REQUIRED", 403);
  };
  await session.start();
  await session.signIn();
  const old = session.getFinancialScope();
  const pending = assert.rejects(old.dashboard());
  await replay.promise;
  await session.signOut();
  api.me.mock.mockImplementation(async () => profile("JPY"));
  await session.signIn();
  finish.resolve();
  await pending;
  assert.equal(session.getFinancialScope().ready, true);
  assert.equal(session.getSnapshot().account.currency, "JPY");
});

async function fixture(t, saved = null, overrides = {}) {
  const { AccountApiError } = await import("../src/auth/account-api.ts");
  const { createAccountSession } = await import("../src/auth/account-session.ts");
  let clock = now;
  const storage = {
    read: t.mock.fn(async () => saved),
    write: t.mock.fn(async (value, pendingExpense, pendingMutation, pendingImport) => {
      saved = pendingExpense ? { refreshToken: value, pendingExpense }
        : pendingMutation ? { refreshToken: value, pendingMutation }
        : pendingImport ? { refreshToken: value, pendingImport } : value;
    }),
    clear: t.mock.fn(async () => { saved = null; }),
  };
  const api = {
    challenge: t.mock.fn(async () => ({ nonce: "server-nonce", challengeId: "challenge", expiresAt: time(300_000) })),
    exchange: t.mock.fn(async () => tokens("a")),
    refresh: t.mock.fn(async () => tokens("b")),
    me: t.mock.fn(async () => profile("EUR")),
    logout: t.mock.fn(async () => {}),
  };
  Object.assign(api, overrides.api);
  Object.assign(storage, overrides.storage);
  const google = t.mock.fn(async () => ({ status: "token", idToken: "fixture-google-token" }));
  const session = createAccountSession(api, storage, google, () => clock);
  return {
    api, storage, google, session, AccountApiError,
    saved: () => saved, advance: (delta) => { clock += delta; },
  };
}

test("the expense form keeps exact amount strings and validates account-local calendar dates", async () => {
  const { emptyExpense, prepareExpense } = await import("../src/finance/expense-draft.ts");
  assert.deepEqual(prepareExpense({ ...emptyExpense, amount: "999999999999,99", categoryId: "owned" }, "2026-01-01"), {
    input: { ...expense, amount: "999999999999.99", source: null }, errors: {},
  });
  const invalid = prepareExpense({ ...emptyExpense, amount: "0.001", localDate: "2026-02-29" }, "2026-01-01");
  assert.deepEqual(Object.keys(invalid.errors).sort(), ["amount", "categoryId", "localDate"]);
});

const importDraft = "ab1b84f6-22c8-4efa-b8f0-04e19d8055a0";
const importInput = { draftId: importDraft, fileName: "fixture.csv", mimeType: "text/csv", mapping: {},
  previewToken: "a".repeat(64), reviewToken: "b".repeat(64), previewAt: time(0) };
const recordedImport = { status: "recorded", importedCount: 2, skippedDuplicateCount: 1,
  createdCategoryCount: 1, createdSubcategoryCount: 2, importedMonth: "2026-01" };

test("CSV recovery identity is durable before dispatch, survives response loss and remains until acknowledgment", async (t) => {
  const first = await fixture(t);
  first.api.confirmCsv = t.mock.fn(async (_input, key) => {
    assert.deepEqual(first.saved().pendingImport, { key, draftId: importDraft });
    assert.equal(JSON.stringify(first.saved()).includes(importInput.fileName), false);
    throw new first.AccountApiError("NETWORK");
  });
  await first.session.start();
  await first.session.signIn();
  const initialScope = first.session.getFinancialScope();
  assert.equal((await initialScope.confirmCsv(importInput, expenseKey)).status, "uncertain");
  assert.equal((await initialScope.confirmCsv(importInput, expenseKey)).status, "busy");
  assert.equal(first.api.confirmCsv.mock.callCount(), 1);

  const second = await fixture(t, first.saved(), { api: { reconcileCsv: async () => recordedImport } });
  await second.session.start();
  const scope = second.session.getFinancialScope();
  const queries = [["finance", "transactions"], ["finance", "dashboard", "month"], ["finance", "insights"], ["finance", "categories"]];
  for (const key of queries) scope.cache.setQueryData(key, {});
  assert.deepEqual(await scope.reconcileCsv(expenseKey), recordedImport);
  assert.deepEqual(second.saved().pendingImport, { key: expenseKey, draftId: importDraft });
  assert.ok(queries.every((key) => scope.cache.getQueryState(key).isInvalidated));

  const third = await fixture(t, second.saved(), { api: { reconcileCsv: async () => recordedImport } });
  await third.session.start();
  assert.deepEqual(await third.session.getFinancialScope().reconcileCsv(expenseKey), recordedImport);
  await third.session.getFinancialScope().finishCsv();
  assert.equal(third.session.getFinancialScope().pendingImport, null);
  assert.equal(typeof third.saved(), "string");
});

test("CSV storage failure prevents dispatch and closed recovery leaves financial caches current", async (t) => {
  const first = await fixture(t);
  first.api.confirmCsv = t.mock.fn(async () => recordedImport);
  await first.session.start();
  await first.session.signIn();
  first.storage.write.mock.mockImplementation(async () => { throw new Error("Unavailable storage"); });
  assert.equal((await first.session.getFinancialScope().confirmCsv(importInput, expenseKey)).status, "storage");
  assert.equal(first.api.confirmCsv.mock.callCount(), 0);

  const pendingImport = { key: expenseKey, draftId: importDraft };
  const second = await fixture(t, { refreshToken: tokens("a").refreshToken, pendingImport }, { api: {
    reconcileCsv: async () => ({ status: "closed" }), modifyCsvDraft: async (action, draftId) => {
      assert.equal(action, "discard");
      assert.equal(draftId, importDraft);
    },
  } });
  await second.session.start();
  const scope = second.session.getFinancialScope();
  scope.cache.setQueryData(["finance", "dashboard"], {});
  assert.deepEqual(await scope.reconcileCsv(expenseKey), { status: "closed" });
  await scope.finishCsv();
  assert.equal(scope.cache.getQueryState(["finance", "dashboard"]).isInvalidated, false);
});

test("a missing CSV recovery endpoint keeps the operation pending through restart", async (t) => {
  const pendingImport = { key: expenseKey, draftId: importDraft };
  const prior = await fixture(t, { refreshToken: tokens("a").refreshToken, pendingImport });
  prior.api.reconcileCsv = t.mock.fn(async () => { throw new prior.AccountApiError("NOT_FOUND"); });
  prior.api.confirmCsv = t.mock.fn(async () => recordedImport);
  await prior.session.start();
  const unavailable = prior.session.getFinancialScope();
  assert.equal((await unavailable.reconcileCsv(expenseKey)).status, "uncertain");
  await unavailable.finishCsv();
  assert.deepEqual(prior.saved().pendingImport, pendingImport);
  assert.equal((await unavailable.confirmCsv(importInput, "different-operation")).status, "busy");
  assert.equal(prior.api.confirmCsv.mock.callCount(), 0);

  const restored = await fixture(t, prior.saved(), { api: { reconcileCsv: async (key) => {
    assert.equal(key, expenseKey);
    return recordedImport;
  } } });
  await restored.session.start();
  const compatible = restored.session.getFinancialScope();
  assert.deepEqual(await compatible.reconcileCsv(expenseKey), recordedImport);
  await compatible.finishCsv();
  assert.equal(restored.session.getFinancialScope().pendingImport, null);
});

test("paused CSV confirmation retains the operation until the original key closes", async (t) => {
  const first = await fixture(t);
  first.api.confirmCsv = t.mock.fn(async () => { throw new first.AccountApiError("TEMPORARILY_UNAVAILABLE"); });
  await first.session.start();
  await first.session.signIn();
  const initial = first.session.getFinancialScope();
  assert.equal((await initial.confirmCsv(importInput, expenseKey)).status, "uncertain");
  assert.deepEqual(first.saved().pendingImport, { key: expenseKey, draftId: importDraft });

  const restarted = await fixture(t, first.saved(), { api: { reconcileCsv: async (key) => {
    assert.equal(key, expenseKey);
    return { status: "closed" };
  } } });
  const confirm = t.mock.fn(async () => recordedImport);
  restarted.api.confirmCsv = confirm;
  await restarted.session.start();
  const scope = restarted.session.getFinancialScope();
  assert.equal((await scope.confirmCsv(importInput, "different-operation")).status, "busy");
  assert.deepEqual(await scope.reconcileCsv(expenseKey), { status: "closed" });
  assert.deepEqual(restarted.saved().pendingImport, { key: expenseKey, draftId: importDraft });
  await scope.finishCsv();
  assert.equal(restarted.session.getFinancialScope().pendingImport, null);
  assert.equal(confirm.mock.callCount(), 0);
});

test("time zone save refreshes the authoritative profile and discards a read from the previous clock", async (t) => {
  const { session, api } = await fixture(t);
  const oldRead = deferred();
  api.dashboard = async () => oldRead.promise;
  api.saveTimeZone = async () => {
    api.me.mock.mockImplementation(async () => ({ ...profile("EUR", "Pacific/Kiritimati"), localDate: "2026-02-01", currentMonth: "2026-02" }));
  };
  await session.start();
  await session.signIn();
  const scope = session.getFinancialScope();
  const discarded = assert.rejects(scope.dashboard(), /Session ended/);
  scope.cache.setQueryData(["finance", "insights"], {});
  await scope.saveTimeZone("Pacific/Kiritimati", time(0));
  assert.equal(session.getFinancialScope().account.currentMonth, "2026-02");
  assert.equal(scope.cache.getQueryState(["finance", "insights"]).isInvalidated, true);
  oldRead.resolve({ month: "2026-01" });
  await discarded;
});

test("Insights follows financial session reads and invalidates for actual and category writes", async (t) => {
  const { session, api } = await fixture(t);
  const { cashFlowQuery } = require("../src/finance/insights-cash-flow.ts");
  const query = { period: 6, changeWindow: 3 };
  api.insights = t.mock.fn(async () => ({ currency: "EUR" }));
  api.createExpense = t.mock.fn(async () => ({ id: "expense" }));
  api.mutation = t.mock.fn(async () => ({ id: "change" }));
  await session.start();
  await session.signIn();
  const scope = session.getFinancialScope();
  const { key } = cashFlowQuery("6", scope.account);
  const signal = new AbortController().signal;
  assert.deepEqual(await scope.insights(query, signal), { currency: "EUR" });
  assert.deepEqual(api.insights.mock.calls[0].arguments.slice(0, 2), [query, tokens("a").accessToken]);
  assert.equal(api.insights.mock.calls[0].arguments[3], signal);

  scope.cache.setQueryData(key, { currency: "EUR" });
  assert.equal((await scope.saveExpense(expense, () => expenseKey)).status, "saved");
  assert.equal(scope.cache.getQueryState(key).isInvalidated, true);
  const commands = [
    [{ operation: "transaction.delete", id: "expense", revision: "revision" }, true],
    [{ operation: "category.lifecycle", id: "owned", revision: "revision", archived: true }, true],
    [{ operation: "plan.generate", type: "BILL", id: "plan", month: "2026-01", revision: "rev", amount: "12.50", localDate: "2026-01-01", note: null }, true],
    [{ operation: "plan.undo", type: "BILL", id: "plan", month: "2026-01", revision: "revision" }, true, true],
    [{ operation: "plan.undo", type: "BILL", id: "plan", month: "2026-01", revision: "revision" }, false, false],
    [{ operation: "plan.link", type: "BILL", id: "plan", month: "2026-01", revision: "revision",
      transactionId: "actual", candidateRevision: "candidate" }, false],
    [{ operation: "plan.skip", type: "BILL", id: "plan", month: "2026-01", revision: "revision" }, false],
    [{ operation: "adjustment.delete", id: "adjustment", revision: "revision" }, false],
  ];
  for (const [command, invalidated, undoChangesActuals] of commands) {
    scope.cache.setQueryData(key, { currency: "EUR" });
    assert.equal((await scope.saveMutation(command, () => expenseKey, undoChangesActuals)).status, "saved");
    assert.equal(scope.cache.getQueryState(key).isInvalidated, invalidated, command.operation);
  }
  await session.signOut();
  assert.equal(scope.cache.getQueryData(key), undefined);
});

test("Insights refreshes recovered planning changes only when recorded actuals may have changed", async (t) => {
  for (const [operation, undoChangesActuals, status, invalidated] of [
    ["plan.skip", undefined, "recorded", false],
    ["plan.link", undefined, "recorded", false],
    ["plan.update", undefined, "recorded", false],
    ["plan.delete", undefined, "recorded", false],
    ["plan.generate", undefined, "recorded", true],
    ["plan.undo", true, "recorded", true],
    ["plan.undo", false, "recorded", false],
    ["plan.undo", undefined, "recorded", true], // Pending receipt from an older client.
    ["plan.generate", undefined, "closed", false],
    ["plan.undo", true, "closed", false],
  ]) {
    await t.test(`${operation} ${String(undoChangesActuals)} ${status}`, async (t) => {
      const { session } = await fixture(t, { refreshToken: tokens("a").refreshToken,
        pendingMutation: { key: expenseKey, operation, undoChangesActuals } }, { api: {
        reconcileMutation: async () => status === "recorded" ? { status, id: "plan" } : { status },
      } });
      await session.start();
      const scope = session.getFinancialScope();
      const { cashFlowQuery } = require("../src/finance/insights-cash-flow.ts");
      const { key } = cashFlowQuery("12", scope.account);
      scope.cache.setQueryData(key, { currency: "EUR" });
      assert.equal((await scope.reconcileMutation(scope.pendingMutation)).status, status);
      assert.equal(scope.cache.getQueryState(key).isInvalidated, invalidated);
      await session.signOut();
    });
  }
});

test("recorded transaction recovery aborts an uncached pre-write Cash flow response and reloads", { timeout: 5000 }, async (t) => {
  const { QueryObserver } = require("@tanstack/react-query");
  const { cashFlowQuery } = require("../src/finance/insights-cash-flow.ts");
  const { session, api } = await fixture(t, { refreshToken: tokens("a").refreshToken,
    pendingMutation: { key: expenseKey, operation: "transaction.delete" } }, { api: {
    reconcileMutation: async () => ({ status: "recorded", id: "expense" }),
  } });
  await session.start();
  const scope = session.getFinancialScope();
  const { key, query } = cashFlowQuery("3", scope.account);
  const revised = { monthlyResult: { months: [{ result: "-12.50" }] } };
  const firstSnapshot = deferred();
  const started = deferred();
  api.insights = t.mock.fn(async () => revised);
  api.insights.mock.mockImplementationOnce(async (_query, _token, _lifecycleSignal, signal) => {
    started.resolve(signal);
    return firstSnapshot.promise;
  });
  const observer = new QueryObserver(scope.cache, {
    queryKey: key, queryFn: ({ signal }) => scope.insights(query, signal), staleTime: 30_000,
  });
  const refreshed = deferred();
  const unsubscribe = observer.subscribe(({ data }) => {
    if (data?.monthlyResult.months[0]?.result === "-12.50") refreshed.resolve(data);
  });
  try {
    const firstSignal = await started.promise;
    assert.equal(observer.getCurrentResult().data, undefined);
    assert.equal((await scope.reconcileMutation(scope.pendingMutation)).status, "recorded");
    assert.equal(firstSignal.aborted, true);
    const data = await refreshed.promise;
    assert.equal(data.monthlyResult.months[0].result, "-12.50");
    firstSnapshot.resolve({ monthlyResult: { months: [{ result: "0.00" }] } });
    await firstSnapshot.promise;
    assert.equal(observer.getCurrentResult().data, data);
    assert.equal(api.insights.mock.callCount(), 2);
  } finally {
    unsubscribe();
    await session.signOut();
  }
});

test("income creation keeps the exact amount, explicit type and optional fields", async () => {
  const { emptyExpense, prepareExpense } = await import("../src/finance/expense-draft.ts");
  const income = prepareExpense({
    ...emptyExpense, type: "INCOME", amount: "999999999999,99", categoryId: "income", source: " Employer ", note: " Fictional ",
  }, "2026-03-31");
  assert.deepEqual(income, {
    input: { type: "INCOME", amount: "999999999999.99", categoryId: "income", subcategoryId: null,
      localDate: "2026-03-31", source: "Employer", note: "Fictional" },
    errors: {},
  });
  assert.equal(prepareExpense({ ...emptyExpense, type: "INCOME", amount: "0.001" }, "2026-03-31").errors.categoryId,
    "Choose an income category.");
});

test("interrupted Phase B writes retain the original in-memory request and reconcile the minimal marker after restart", async (t) => {
  const f = await fixture(t);
  const marker = { key: expenseKey, operation: "transaction.update" };
  const original = {
    operation: marker.operation, id: "fixture-transaction", revision: "a".repeat(64), transaction: { ...expense },
  };
  f.api.mutation = t.mock.fn(async (payload, key) => {
    assert.deepEqual(payload, original);
    assert.equal(key, marker.key);
    assert.deepEqual(f.saved(), { refreshToken: tokens("a").refreshToken, pendingMutation: marker });
    throw new f.AccountApiError("NETWORK");
  });
  await f.session.start();
  await f.session.signIn();
  const scope = f.session.getFinancialScope();
  assert.deepEqual(await scope.saveMutation(original, () => marker.key), { status: "uncertain" });
  const edited = { ...original, transaction: { ...expense, amount: "11.11" } };
  assert.equal(f.session.getFinancialScope().canRetryMutation(original), true);
  assert.equal(f.session.getFinancialScope().canRetryMutation(edited), false);
  assert.deepEqual(await scope.saveMutation(edited, () => assert.fail("Cannot reserve another write")), { status: "reconcile" });
  assert.equal(f.api.mutation.mock.callCount(), 1);

  const restarted = await fixture(t, f.saved());
  restarted.api.reconcileMutation = t.mock.fn(async (operation, key, access) => {
    assert.deepEqual([operation, key, access], [marker.operation, marker.key, tokens("b").accessToken]);
    return { status: "recorded", id: original.id };
  });
  await restarted.session.start();
  const afterRestart = restarted.session.getFinancialScope();
  assert.deepEqual(afterRestart.pendingMutation, marker);
  assert.equal(afterRestart.canRetryMutation(original), false);
  assert.deepEqual(await afterRestart.reconcileMutation({ ...marker, operation: "category.create" }), false);
  assert.deepEqual(await afterRestart.reconcileMutation(marker), { status: "recorded", id: original.id });
  assert.equal(restarted.api.reconcileMutation.mock.callCount(), 1);
  assert.equal(restarted.saved(), tokens("b").refreshToken);
});

test("Phase D stores the plan command before dispatch and only retries its exact key after restart", async (t) => {
  const request = { operation: "plan.create", type: "BILL", input: {
    name: "Fictional plan", amount: "999999999999.99", categoryId: "owned", subcategoryId: null,
    day: 28, source: null, note: "Fictional note",
  } };
  const expected = { key: expenseKey, operation: request.operation, payload: JSON.stringify(request) };
  const first = await fixture(t);
  first.api.mutation = t.mock.fn(async (payload, key) => {
    assert.equal(key, expenseKey);
    assert.deepEqual(payload, request);
    assert.deepEqual(first.saved().pendingMutation, expected);
    throw new first.AccountApiError("NETWORK");
  });
  await first.session.start();
  await first.session.signIn();
  assert.deepEqual(await first.session.getFinancialScope().saveMutation(request, () => expenseKey), { status: "uncertain" });

  const restarted = await fixture(t, first.saved());
  restarted.api.mutation = t.mock.fn(async (payload, key) => {
    assert.equal(key, expenseKey);
    assert.deepEqual(payload, request);
    return { id: "fictional-plan" };
  });
  await restarted.session.start();
  const scope = restarted.session.getFinancialScope();
  assert.deepEqual(scope.pendingMutation, expected);
  const changed = { ...request, input: { ...request.input, amount: "1.00" } };
  const noReplacement = () => assert.fail("Cannot reserve a replacement key");
  assert.deepEqual(await scope.saveMutation(changed, noReplacement), { status: "reconcile" });
  assert.equal(restarted.api.mutation.mock.callCount(), 0);
  assert.equal(scope.canRetryMutation(request), true);
  assert.deepEqual(await scope.saveMutation(request, noReplacement), { status: "saved", id: "fictional-plan" });
  assert.equal(restarted.api.mutation.mock.callCount(), 1);
  assert.equal(restarted.saved(), tokens("b").refreshToken);
});

test("Phase D resolves each direct action from the exact receipt after restart", async (t) => {
  const { recordedPlanMessage, planReceiptFeedback } = await import("../src/finance/plan-receipt.ts");
  const target = { type: "BILL", id: "fixture-plan" };
  const revision = "a".repeat(64);
  const month = "2026-01";
  const actions = [
    [{ operation: "plan.skip", ...target, revision, month }, "Plan skipped for this month."],
    [{ operation: "plan.undo", ...target, revision, month }, "Monthly handling undone."],
    [{ operation: "plan.lifecycle", ...target, revision, active: true }, "Plan activated."],
    [{ operation: "plan.lifecycle", ...target, revision, active: false }, "Plan deactivated."],
    [{ operation: "plan.delete", ...target, revision }, "Plan deleted."],
  ];
  for (const [command, success] of actions) {
    for (const status of ["recorded", "closed"]) {
      await t.test(success + " " + status, async (t) => {
        const payload = JSON.stringify(command);
        const marker = { key: expenseKey, operation: command.operation, payload };
        const f = await fixture(t, { refreshToken: tokens("a").refreshToken, pendingMutation: marker });
        const pending = deferred();
        const result = status === "recorded" ? { status, id: "fixture-result" } : { status };
        f.api.reconcileMutation = t.mock.fn(() => pending.promise);
        f.api.mutation = t.mock.fn(async () => ({ id: command.id }));
        await f.session.start();
        const scope = f.session.getFinancialScope();
        assert.equal(scope.canRetryMutation(command), true);
        const detail = { ...target, month: command.month };
        assert.equal(recordedPlanMessage(marker, undefined, detail), success);
        assert.equal(planReceiptFeedback(marker), success);
        assert.equal(recordedPlanMessage(marker), undefined);
        assert.equal(recordedPlanMessage(marker, undefined, { ...detail, id: "different-plan" }), undefined);
        assert.equal(recordedPlanMessage(marker, undefined, { ...detail, type: "INCOME" }), undefined);
        assert.equal(recordedPlanMessage(marker, undefined, { ...detail, month: "2026-02" }), undefined);
        const submitted = { key: marker.key, payload, success };
        assert.equal(recordedPlanMessage(marker, submitted), success);
        assert.equal(recordedPlanMessage(marker, { ...submitted, key: "another-key" }, detail), undefined);
        const changed = { ...command, revision: "b".repeat(64) };
        assert.equal(recordedPlanMessage(marker, { ...submitted, payload: JSON.stringify(changed) }, detail), undefined);
        assert.equal(recordedPlanMessage({ ...marker, operation: "plan.generate" }, submitted, detail), undefined);
        assert.deepEqual(await scope.reconcileMutation({ ...marker, payload: JSON.stringify(changed) }), false);
        assert.equal(f.api.reconcileMutation.mock.callCount(), 0);

        const verifying = scope.reconcileMutation(marker);
        assert.equal(scope.isWriteBusy(), true, "Navigation guard sees verification before the next render");
        assert.deepEqual(await scope.saveMutation(command, () => assert.fail("Cannot reserve a key during verification")), { status: "busy" });
        pending.resolve(result);
        assert.deepEqual(await verifying, result);
        assert.equal(scope.isWriteBusy(), false);
        assert.equal(f.session.getFinancialScope().pendingMutation, null);
        assert.equal(scope.canRetryMutation(command), false);
        if (status === "closed") {
          const newKey = "a61b84f6-22c8-4efa-b8f0-04e19d8055a1";
          assert.equal((await scope.saveMutation(changed, () => newKey)).status, "saved");
          assert.deepEqual(f.api.mutation.mock.calls[0].arguments.slice(0, 2), [changed, newKey]);
        }
      });
    }
  }
});

test("Phase D does not complete a different draft with a recorded receipt", async () => {
  const { recordedPlanMessage } = await import("../src/finance/plan-receipt.ts");
  const command = { operation: "plan.create", type: "BILL", input: { name: "Original", amount: "12.25", day: 1 } };
  const payload = JSON.stringify(command);
  const marker = { operation: command.operation, key: expenseKey, payload };
  const submitted = { key: expenseKey, payload, success: "Plan added." };
  assert.equal(recordedPlanMessage(marker, submitted), "Plan added.");
  assert.equal(recordedPlanMessage(marker), undefined, "A new editor never claims a receipt just because it has the same operation");
  assert.equal(recordedPlanMessage(marker, {
    ...submitted, payload: JSON.stringify({ ...command, input: { ...command.input, amount: "12.26" } }),
  }), undefined);
  const lifecycle = { operation: "plan.lifecycle", type: "BILL", id: "fixture-plan", revision: "a".repeat(64), active: false };
  assert.equal(recordedPlanMessage({ ...marker, operation: lifecycle.operation, payload: JSON.stringify(lifecycle) },
    { key: expenseKey, payload: JSON.stringify({ ...lifecycle, active: true }), success: "Plan activated." }), undefined);
});

test("after restart, interrupted record writes must be verified before replacement", async (t) => {
  const revision = "a".repeat(64);
  const cases = [
    { operation: "transaction.delete", id: "fixture-transaction", revision },
    { operation: "category.update", id: "fixture-category", revision, renamed: [], added: ["Review"], removed: [] },
    { operation: "category.lifecycle", id: "fixture-category", revision, archived: true },
    { operation: "category.lifecycle", id: "fixture-category", revision, archived: false },
    { operation: "adjustment.create", id: "fixture-adjustment", input: { amount: "12.34", effectiveMonth: "2025-12", note: "Fictional" } },
    { operation: "adjustment.update", id: "fixture-adjustment", revision, input: { amount: "23.45", effectiveMonth: "2025-12", note: "Fictional" } },
    { operation: "adjustment.delete", id: "fixture-adjustment", revision },
  ];
  for (const original of cases) {
    for (const status of ["recorded", "closed"]) {
      await t.test(`${original.operation} ${original.archived ?? ""} ${status}`, async (t) => {
        const marker = { key: expenseKey, operation: original.operation };
        const f = await fixture(t, { refreshToken: tokens("a").refreshToken, pendingMutation: marker });
        const outcome = status === "recorded" ? { status, id: original.id } : { status };
        f.api.reconcileMutation = t.mock.fn(async () => outcome);
        f.api.mutation = t.mock.fn(async () => assert.fail("Unresolved draft must never reach the mutation endpoint"));
        await f.session.start();
        const scope = f.session.getFinancialScope();
        assert.deepEqual(scope.pendingMutation, marker);
        assert.equal(scope.canRetryMutation(original), false);
        assert.deepEqual(await scope.saveMutation(original, () => assert.fail("Must not reserve a replacement key")),
          { status: "reconcile" });
        assert.deepEqual(await scope.reconcileMutation(marker), outcome);
        assert.deepEqual(f.api.reconcileMutation.mock.calls[0].arguments.slice(0, 2), [marker.operation, marker.key]);
        assert.equal(f.api.mutation.mock.callCount(), 0);
        assert.equal(f.session.getFinancialScope().pendingMutation, null);
        assert.equal(f.saved(), tokens("b").refreshToken);
      });
    }
  }
});

test("losing completed setup releases the uncertain draft while retaining reconciliation identity", async (t) => {
  const f = await fixture(t);
  const marker = { key: expenseKey, operation: "category.create" };
  const input = { operation: marker.operation, name: "Fictional category", type: "INCOME", subcategoryNames: [] };
  f.api.mutation = t.mock.fn(async () => { throw new f.AccountApiError("NETWORK"); });
  f.api.reconcileMutation = t.mock.fn(async () => ({ status: "closed" }));
  await f.session.start();
  await f.session.signIn();
  const scope = f.session.getFinancialScope();
  assert.deepEqual(await scope.saveMutation(input, () => marker.key), { status: "uncertain" });
  assert.equal(f.session.getFinancialScope().canRetryMutation(input), true);

  f.api.me.mock.mockImplementation(async () => profile("EUR", null));
  await f.session.revalidate();
  assert.equal(f.session.getFinancialScope(), null);
  assert.deepEqual(f.saved(), { refreshToken: tokens("a").refreshToken, pendingMutation: marker });
  await assert.doesNotReject(scope.saveMutation(input, () => assert.fail("Cannot reserve another write")));

  f.api.me.mock.mockImplementation(async () => profile("EUR"));
  await f.session.revalidate();
  const restored = f.session.getFinancialScope();
  assert.equal(restored.canRetryMutation(input), false);
  assert.deepEqual(await restored.saveMutation(input, () => assert.fail("Cannot reserve another write")), { status: "reconcile" });
  assert.deepEqual(await restored.reconcileMutation(marker), { status: "closed" });
  assert.equal(f.api.mutation.mock.callCount(), 1);
  assert.deepEqual(f.api.reconcileMutation.mock.calls[0].arguments.slice(0, 2), [marker.operation, marker.key]);
  assert.equal(f.saved(), tokens("a").refreshToken);
});

test("a double tap sends one expense after the marker is saved; a failed refresh cannot undo success", async (t) => {
  const entered = deferred();
  const allow = deferred();
  const f = await fixture(t);
  f.api.createExpense = t.mock.fn(async () => {
    entered.resolve();
    assert.deepEqual(f.saved().pendingExpense, { key: expenseKey, month: "2026-01" });
    await allow.promise;
    return { id: "created-id" };
  });
  await f.session.start();
  await f.session.signIn();
  const scope = f.session.getFinancialScope();
  scope.cache.invalidateQueries = t.mock.fn(async () => { throw Error("offline"); });
  const first = scope.saveExpense(expense, () => expenseKey);
  await entered.promise;
  assert.deepEqual(await scope.saveExpense(expense, () => { throw Error("must not generate a second key"); }), { status: "busy" });
  allow.resolve();
  assert.deepEqual(await first, { status: "saved", id: "created-id" });
  assert.equal(f.api.createExpense.mock.callCount(), 1);
  assert.equal(scope.cache.invalidateQueries.mock.callCount(), 1);
  assert.equal(f.session.getFinancialScope().pendingExpense, null);
});

test("a lost expense response keeps its original payload; coordinated bearer renewal preserves both marker and key", async (t) => {
  const f = await fixture(t);
  f.api.createExpense = t.mock.fn(async () => { throw new f.AccountApiError("NETWORK"); });
  await f.session.start();
  await f.session.signIn();
  const scope = f.session.getFinancialScope();
  assert.deepEqual(await scope.saveExpense(expense, () => expenseKey), { status: "uncertain" });
  assert.deepEqual(await scope.saveExpense({ ...expense, amount: "12.51" }, () => "never"), { status: "reconcile" });
  assert.equal(f.api.createExpense.mock.callCount(), 1);
  f.api.createExpense.mock.mockImplementation(async (payload, key, access) => {
    assert.equal(key, expenseKey);
    assert.deepEqual(payload, expense);
    assert.deepEqual(f.saved().pendingExpense, { key: expenseKey, month: "2026-01" });
    if (access === tokens("a").accessToken) throw new f.AccountApiError("UNAUTHENTICATED", 401);
    return { id: "first-commit" };
  });
  assert.deepEqual(await scope.saveExpense(expense, () => { throw Error("must reuse the same key"); }), { status: "saved", id: "first-commit" });
  assert.equal(f.api.refresh.mock.callCount(), 1);
  assert.equal(f.api.createExpense.mock.callCount(), 3);
  assert.equal(f.saved(), tokens("b").refreshToken);
});

test("a field rejection returns safe errors and lets the same draft be corrected", async (t) => {
  const f = await fixture(t);
  f.api.createExpense = t.mock.fn(async () => { throw new f.AccountApiError("VALIDATION_FAILED", 422, undefined, { categoryId: "Choose an expense category." }); });
  await f.session.start();
  await f.session.signIn();
  const scope = f.session.getFinancialScope();
  const result = await scope.saveExpense(expense, () => expenseKey);
  assert.equal(result.status, "rejected");
  assert.equal(result.error.fieldErrors.categoryId, "Choose an expense category.");
  assert.equal(f.session.getFinancialScope().pendingExpense, null);
  assert.deepEqual(f.api.createExpense.mock.calls[0].arguments[0], expense);
});

test("the SecureStore envelope contains only the credential and minimal interrupted-save marker", async (t) => {
  const { createSessionStorage } = await import("../src/auth/session-storage.ts");
  let marker = "signed-in";
  let credential = tokens("a").refreshToken;
  const store = createSessionStorage({
    readSessionMarker: async () => marker,
    writeSessionMarker: async (active) => { marker = active ? "signed-in" : "signed-out"; },
    readCredential: async () => credential,
    writeCredential: async (value) => { credential = value; },
    deleteCredential: async () => { credential = null; },
  });
  await store.write(credential, { key: expenseKey, month: "2026-01", amount: "12.50", note: "should not persist" });
  assert.deepEqual(JSON.parse(credential), {
    refreshToken: tokens("a").refreshToken, pendingExpense: { key: expenseKey, month: "2026-01" },
  });
  const f = await fixture(t, null, { storage: store });
  f.api.createExpense = t.mock.fn(async () => ({ id: "new-id" }));
  f.api.reconcileExpense = t.mock.fn(async () => ({ status: "closed" }));
  await f.session.start();
  const scope = f.session.getFinancialScope();
  assert.equal(scope.pendingExpense.month, "2026-01");
  assert.equal(f.api.createExpense.mock.callCount(), 0);
  assert.deepEqual(JSON.parse(credential).pendingExpense, scope.pendingExpense);
  assert.deepEqual(await scope.saveExpense(expense, () => "never"), { status: "reconcile" });
  assert.deepEqual(await scope.reconcileExpense(scope.pendingExpense), { status: "closed" });
  assert.equal(f.api.reconcileExpense.mock.calls[0].arguments[0], expenseKey);
  await f.session.signOut();
  assert.equal(credential, null);
});

test("the SecureStore envelope preserves revision-pinned undo effects across restarts", async () => {
  const { createSessionStorage } = await import("../src/auth/session-storage.ts");
  let credential = null;
  const stores = {
    readSessionMarker: async () => "signed-in",
    writeSessionMarker: async () => {},
    readCredential: async () => credential,
    writeCredential: async (value) => { credential = value; },
    deleteCredential: async () => { credential = null; },
  };
  const refreshToken = tokens("a").refreshToken;
  for (const effect of [true, false, undefined]) {
    const pendingMutation = { key: expenseKey, operation: "plan.undo", payload: '{"operation":"plan.undo"}',
      ...(effect !== undefined ? { undoChangesActuals: effect } : {}) };
    await createSessionStorage(stores).write(refreshToken, null, pendingMutation);
    assert.deepEqual(await createSessionStorage(stores).read(), { refreshToken, pendingMutation });
  }
});

test("late expense success after logout cannot refresh or update a different account", async (t) => {
  const entered = deferred();
  const completed = deferred();
  const f = await fixture(t);
  f.api.createExpense = async () => { entered.resolve(); return completed.promise; };
  await f.session.start();
  await f.session.signIn();
  const old = f.session.getFinancialScope();
  const saving = assert.rejects(old.saveExpense(expense, () => expenseKey));
  await entered.promise;
  await f.session.signOut();
  f.api.me.mock.mockImplementation(async () => profile("JPY"));
  await f.session.signIn();
  completed.resolve({ id: "first-account-only" });
  await saving;
  assert.equal(f.session.getFinancialScope().pendingExpense, null);
  assert.equal(f.session.getFinancialScope().account.currency, "JPY");
});

test("cold start shares one refresh, writes before exposing the session, and reads /me again after browser setup",
  async (t) => {
    const entered = deferred();
    const allowWrite = deferred();
    let activeProfile = profile("GBP", null);
    const { session, api } = await fixture(t, tokens("a").refreshToken, {
      storage: { write: async () => { entered.resolve(); await allowWrite.promise; } },
      api: { me: t.mock.fn(async () => activeProfile) },
    });
    const boot = session.start();
    await entered.promise;
    const concurrent = session.revalidate();
    assert.equal(api.refresh.mock.callCount(), 1);
    assert.equal(api.me.mock.callCount(), 0);
    assert.equal(session.getSnapshot().account, null);
    allowWrite.resolve();
    await Promise.all([boot, concurrent]);
    assert.equal(session.getSnapshot().account.setupStatus, "TIME_ZONE_REQUIRED");
    activeProfile = profile("GBP");
    await session.revalidate();
    assert.deepEqual(session.getSnapshot().account, activeProfile);
  });

test("pending logout clears the screen immediately and an old response cannot appear after switching accounts", async (t) => {
  const entered = deferred();
  const late = deferred();
  let callCount = 0;
  const mockRead = t.mock.fn(async () => {
    callCount++;
    if (callCount === 1) return profile("EUR");
    if (callCount === 2) { entered.resolve(); return late.promise; }
    return profile("JPY");
  });
  const { session, api, saved, google } = await fixture(t, null, { api: { me: mockRead } });
  await session.start();
  await session.signIn();
  assert.equal(google.mock.calls[0].arguments[0], "server-nonce");
  assert.deepEqual(api.exchange.mock.calls[0].arguments.slice(0, 2), ["challenge", "fixture-google-token"]);
  const stale = session.revalidate();
  await entered.promise;
  const logout = session.signOut();
  assert.equal(session.getSnapshot().account, null);
  await logout;
  assert.equal(saved(), null);
  await session.signIn();
  late.resolve(profile("EUR"));
  await stale;
  assert.equal(session.getSnapshot().account.currency, "JPY");
  assert.equal(api.logout.mock.calls[0].arguments[0], tokens("a").refreshToken);
});

test("logout racing an in-flight rotation deletes the persisted successor after the write", async (t) => {
  const writeStarted = deferred();
  const allowWrite = deferred();
  let persisted = tokens("a").refreshToken;
  const { session, api } = await fixture(t, persisted, {
    storage: {
      write: async (value) => { writeStarted.resolve(); await allowWrite.promise; persisted = value; },
      clear: async () => { persisted = null; },
    },
  });
  const boot = session.start();
  await writeStarted.promise;
  const logout = session.signOut();
  assert.equal(session.getSnapshot().account, null);
  allowWrite.resolve();
  await Promise.all([boot, logout]);
  assert.equal(persisted, null);
  assert.equal(session.getSnapshot().phase, "signed-out");
  assert.equal(api.logout.mock.calls[0].arguments[0], tokens("b").refreshToken);
});

test("a protected 401 refreshes once and replays once, but a rejected refresh clears credentials and data", async (t) => {
  const { session, api, saved, AccountApiError } = await fixture(t);
  await session.start();
  await session.signIn();
  api.me.mock.mockImplementationOnce(async () => { throw new AccountApiError("UNAUTHENTICATED", 401); });
  await session.revalidate();
  assert.equal(api.refresh.mock.callCount(), 1);
  assert.deepEqual(api.me.mock.calls.map((call) => call.arguments[0]), [
    tokens("a").accessToken, tokens("a").accessToken, tokens("b").accessToken,
  ]);
  api.me.mock.mockImplementationOnce(async () => { throw new AccountApiError("UNAUTHENTICATED", 401); });
  api.refresh.mock.mockImplementationOnce(async () => { throw new AccountApiError("UNAUTHENTICATED", 401); });
  await session.revalidate();
  assert.equal(session.getSnapshot().phase, "signed-out");
  assert.equal(session.getSnapshot().account, null);
  assert.equal(saved(), null);
});

test("read failures keep an unexpired profile, uncertain rotation never auto-retries, and explicit retry restores it", async (t) => {
  const { session, api, saved, advance, AccountApiError } = await fixture(t);
  await session.start();
  await session.signIn();
  api.me.mock.mockImplementationOnce(async () => { throw new AccountApiError("NETWORK"); });
  await session.revalidate();
  assert.equal(session.getSnapshot().account.currency, "EUR");
  advance(15 * 60_000);
  api.refresh.mock.mockImplementationOnce(async () => { throw new AccountApiError("NETWORK"); });
  await session.revalidate();
  assert.equal(session.getSnapshot().account, null);
  assert.equal(session.getSnapshot().notice, "refresh-uncertain");
  assert.equal(saved(), tokens("a").refreshToken);
  await session.revalidate();
  assert.equal(api.refresh.mock.callCount(), 1);
  api.refresh.mock.mockImplementationOnce(async () => ({
    ...tokens("b"), accessTokenExpiresAt: time(30 * 60_000),
  }));
  await session.revalidate(true);
  assert.equal(saved(), tokens("b").refreshToken);
  assert.equal(session.getSnapshot().account.currency, "EUR");
});

test("unknown Google accounts cannot create a session and offline logout still clears the device", async (t) => {
  const { session, api, saved, AccountApiError } = await fixture(t);
  await session.start();
  api.exchange.mock.mockImplementationOnce(async () => { throw new AccountApiError("WEB_ACCOUNT_REQUIRED", 403); });
  await session.signIn();
  assert.equal(saved(), null);
  assert.equal(session.getSnapshot().notice, "web-account-required");
  assert.equal(api.me.mock.callCount(), 0);
  await session.signIn();
  api.logout.mock.mockImplementationOnce(async () => { throw new AccountApiError("NETWORK"); });
  await session.signOut();
  assert.equal(saved(), null);
  assert.equal(session.getSnapshot().account, null);
  assert.equal(session.getSnapshot().notice, "revocation-unconfirmed");
});

test("native requests omit cookies and reject redirects so credentials stay on the configured HTTPS origin", async (t) => {
  const { createAccountApi } = await import("../src/auth/account-api.ts");
  const fetchMock = t.mock.fn(async (url, init) => {
    assert.equal(new URL(url).origin, "https://pilot.example.ts.net");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(new URL(url).search, "");
    if (new URL(url).pathname === "/api/v1/me") return Response.json({ data: profile("EUR") });
    return new Response(null, { status: 204 });
  });
  const api = createAccountApi("https://pilot.example.ts.net", fetchMock);
  await api.me(tokens("a").accessToken, new AbortController().signal);
  assert.equal(fetchMock.mock.calls[0].arguments[1].headers.Authorization, "Bearer " + tokens("a").accessToken);
  await api.logout(tokens("a").refreshToken);
  assert.deepEqual(JSON.parse(fetchMock.mock.calls[1].arguments[1].body), { refreshToken: tokens("a").refreshToken });
});

test("native transaction continuations forward the complete filter scope through the bearer transport", async () => {
  const { createAccountApi } = await import("../src/auth/account-api.ts");
  const request = { month: "2026-01", type: "EXPENSE", categoryId: "a&b", subcategoryId: "c/d", cursor: "v1.body.signature" };
  const fetchMock = async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin + url.pathname, "https://pilot.example.ts.net/api/v1/transactions");
    assert.deepEqual(Object.fromEntries(url.searchParams), request);
    assert.equal(options.headers.Authorization, "Bearer " + tokens("a").accessToken);
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    return Response.json({ data: { month: request.month, currency: "EUR", items: [], nextCursor: null } });
  };
  const api = createAccountApi("https://pilot.example.ts.net", fetchMock);
  assert.deepEqual(await api.transactions(request, tokens("a").accessToken, new AbortController().signal), {
    month: request.month, currency: "EUR", items: [], nextCursor: null,
  });
});

test("offline logout survives restart even when both secure deletion and overwrite fail", async () => {
  const { createSessionStorage } = await import("../src/auth/session-storage.ts");
  const credential = tokens("a").refreshToken;
  let marker = "signed-in";
  const stores = {
    readSessionMarker: async () => marker,
    writeSessionMarker: async (active) => { marker = active ? "signed-in" : "signed-out"; },
    readCredential: async () => credential,
    writeCredential: async () => { throw new Error("fixture keychain locked"); },
    deleteCredential: async () => { throw new Error("fixture keychain locked"); },
  };
  const firstProcess = createSessionStorage(stores);
  assert.equal(await firstProcess.read(), credential);
  await firstProcess.clear();
  assert.equal(await createSessionStorage(stores).read(), null);
});
