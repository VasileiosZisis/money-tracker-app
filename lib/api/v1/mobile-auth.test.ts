import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { createRequire, register } from "node:module";
import { beforeEach, mock, test } from "node:test";

import { digestKey, fake, initialTime, resetLifecycleTestDatabase } from "@/lib/auth/mobile/lifecycle-test-db";
import { Prisma } from "@/generated/prisma/client";

// Use NextAuth's actual CommonJS provider export in the plain Node worker.
const loadCommonJs = createRequire(import.meta.url);
export const googleProvider = loadCommonJs("next-auth/providers/google").default;
const accountLookup = mock.fn(async ({ where }: { where: { id: string } }) =>
  where.id === "legacy" ? { currency: "GBP", hasCompletedSetup: true, timeZone: null } :
    where.id === "incomplete" ? { currency: "USD", hasCompletedSetup: false, timeZone: "America/Los_Angeles" } :
      where.id === "fixture-api-user" ? { currency: "EUR", hasCompletedSetup: true, timeZone: "Pacific/Auckland" } : null,
);
const financialGroup = mock.fn<(query: unknown) => Promise<unknown[]>>(async () => []);
const financialCategories = mock.fn<(query: unknown) => Promise<unknown[]>>(async () => []);
const financialTransactions = mock.fn<(query: unknown) => Promise<unknown[]>>(async () => []);
export const revalidatePath = mock.fn<(path: string) => void>(() => {});
export const db = {
  user: { findUnique: accountLookup },
  transaction: { groupBy: financialGroup, findMany: financialTransactions },
  category: { findMany: financialCategories, findFirst: async () => null },
  subcategory: { findFirst: async () => null },
};
const overrides = new Map([
  ["server-only", "data:text/javascript,export%20%7B%7D"],
  ["@/lib/auth/mobile/mobile-pool", new URL("../../auth/mobile/lifecycle-test-db.ts", import.meta.url).href],
  ["@/lib/db", import.meta.url],
  ["next/cache", import.meta.url],
  ["next-auth/providers/google", `data:text/javascript,${encodeURIComponent(
    `export { googleProvider as default } from ${JSON.stringify(import.meta.url)};`,
  )}`],
]);
const resolver = `
let overrides;
export function initialize(data) { overrides = data; }
export function resolve(specifier, context, nextResolve) {
  const url = overrides.get(specifier);
  return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(resolver)}`, { data: overrides });

const challengeRoute = await import("@/app/api/v1/auth/google/challenge/route");
const exchangeRoute = await import("@/app/api/v1/auth/google/exchange/route");
const refreshRoute = await import("@/app/api/v1/auth/refresh/route");
const logoutRoute = await import("@/app/api/v1/auth/logout/route");
const { requireMobileBearer } = await import("./mobile-bearer");
const { createMobileChallengeId, createMobileToken, digestMobileNonce, digestMobileToken } =
  await import("@/lib/auth/mobile/credentials");
const { rotateMobileRefresh } = await import("@/lib/auth/mobile/session-service");

const routes = [challengeRoute, exchangeRoute, refreshRoute, logoutRoute];
const userId = "fixture-api-user";
const subject = "fixture-api-subject";
const nonce = "ab".repeat(32);
const audience = "100000000001-fixture-web.apps.googleusercontent.com";
const presenter = "100000000002-fixture-android.apps.googleusercontent.com";
const kid = "mobile-api-fixture-key";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const minute = 60_000;
const day = 24 * 60 * minute;
const limit = 16 * 1024;
const at = (offset = 0) => new Date(initialTime + offset);
let googleUnavailable = false;

mock.timers.enable({ apis: ["Date"], now: initialTime });
mock.method(globalThis, "fetch", async (url: RequestInfo | URL) => {
  assert.equal(url.toString(), "https://www.googleapis.com/oauth2/v1/certs");
  assert.equal(fake.inTransaction, false);
  fake.trace.push("google.keys");
  return googleUnavailable ? Response.json({}, { status: 503 })
    : Response.json({ [kid]: pem }, { headers: { "cache-control": "max-age=0" } });
});

beforeEach(() => {
  accountLookup.mock.resetCalls();
  financialGroup.mock.resetCalls();
  financialCategories.mock.resetCalls();
  financialTransactions.mock.resetCalls();
  revalidatePath.mock.resetCalls();
  process.env.MOBILE_TRANSACTION_CURSOR_SECRET = Buffer.alloc(32, 54).toString("base64url");
  delete process.env.MOBILE_AUTH_PRIVATE_PROXY_KEY;
  delete process.env.MOBILE_PILOT_OWNER_USER_ID;
  delete process.env.MOBILE_AUTH_PRODUCTION_INGRESS;
  resetLifecycleTestDatabase();
  fake.state.users.add(userId);
  fake.state.accounts.set(subject, userId);
  googleUnavailable = false;
  process.env.VERCEL = "1";
  process.env.VERCEL_ENV = "preview";
  process.env.MOBILE_AUTH_API_ENABLED = "true";
  process.env.MOBILE_RATE_LIMIT_KEY_SECRET = Buffer.alloc(32, 73).toString("base64url");
  process.env.MOBILE_GOOGLE_AUDIENCE = audience;
  process.env.MOBILE_GOOGLE_ALLOWED_PRESENTERS = presenter;
});

const expenseCategory = "cexpense000000000000000001";
const expenseSubcategory = "cexpense000000000000000002";
const incomeCategory = "cincome000000000000000001";
const foreignCategory = "cforeign00000000000000001";
const expenseKey = "a61b84f6-22c8-4efa-b8f0-04e19d8055a0";
const anotherExpenseKey = "5dbad082-ae87-4a05-9785-c5df4b542689";
const expenseBody = { type: "EXPENSE", amount: "12.5", localDate: "2026-11-26", categoryId: expenseCategory };

function expenseFixture() {
  const { accessToken } = sessionFixture();
  fake.state.writePreferences.set(userId, { hasCompletedSetup: true, timeZone: "Pacific/Auckland" });
  fake.state.writeCategories.set(expenseCategory, { userId, type: "EXPENSE" });
  fake.state.writeCategories.set(incomeCategory, { userId, type: "INCOME" });
  fake.state.writeCategories.set(foreignCategory, { userId: "another-user", type: "EXPENSE" });
  fake.state.writeSubcategories.set(expenseSubcategory, expenseCategory);
  return accessToken;
}

function expenseRequest(access: string | null, body: unknown = expenseBody, key = expenseKey) {
  const headers = new Headers({ "content-type": "application/json", "idempotency-key": key });
  if (access) headers.set("authorization", "Bearer " + access);
  else headers.set("cookie", "next-auth.session-token=fixture-cookie");
  return new Request("https://app.example.invalid/api/v1/transactions", { method: "POST", headers, body: JSON.stringify(body) });
}

test("transaction POST uses bearer, setup, strict headers and field validation", async () => {
  const { POST, HEAD, OPTIONS } = await import("@/app/api/v1/transactions/route");
  const access = expenseFixture();
  assert.equal(HEAD().headers.get("allow"), "GET, POST");
  assert.equal(OPTIONS().status, 405);
  await expectFailure(await POST(expenseRequest(null)), 401, "UNAUTHENTICATED");
  await expectFailure(await POST(expenseRequest("invalid")), 401, "UNAUTHENTICATED");
  process.env.MOBILE_AUTH_API_ENABLED = "false";
  await expectFailure(await POST(expenseRequest(access)), 503, "TEMPORARILY_UNAVAILABLE");
  process.env.MOBILE_AUTH_API_ENABLED = "true";
  for (const key of ["", "invalid", expenseKey + ", " + expenseKey]) {
    await expectFailure(await POST(expenseRequest(access, expenseBody, key)), 400, "INVALID_REQUEST");
  }
  await expectFailure(await POST(expenseRequest(access, { ...expenseBody, userId: "different" })), 400, "INVALID_REQUEST");
  for (const amount of [0.1, "0.00", "-1", "1.001", "1000000000000.00", "1e2"]) {
    const response = await POST(expenseRequest(access, { ...expenseBody, amount }));
    assert.equal(response.status, 422);
    assert.ok((await response.json()).error.fieldErrors.amount);
  }
  for (const invalid of [
    { localDate: "2026-02-29", field: "localDate" },
    { source: { value: "invalid" }, field: "source" },
  ]) {
    const { field, ...body } = invalid;
    const response = await POST(expenseRequest(access, { ...expenseBody, ...body }));
    assert.equal(response.status, 422);
    assert.ok((await response.json()).error.fieldErrors[field]);
  }
  fake.state.writePreferences.set(userId, { hasCompletedSetup: true, timeZone: null });
  await expectFailure(await POST(expenseRequest(access)), 403, "SETUP_REQUIRED");
  assert.equal(fake.state.writtenTransactions.size, 0);
  assert.equal(fake.state.writeReceipts.size, 0);
});

test("transaction POST writes exact expense and income values and returns the original result across retries and deletion", async () => {
  const { POST } = await import("@/app/api/v1/transactions/route");
  const access = expenseFixture();
  const body = { ...expenseBody, subcategoryId: expenseSubcategory, source: "  Bakery  ", note: " " };
  const response = await POST(expenseRequest(access, body));
  assert.equal(response.status, 201);
  commonHeaders(response);
  const { data: { id } } = await response.json();
  const { z } = await import("zod");
  assert.equal(z.string().cuid().safeParse(id).success, true);
  assert.deepEqual(fake.state.writtenTransactions.get(id)?.slice(1), [
    userId, "EXPENSE", "12.50", expenseBody.localDate, expenseCategory, expenseSubcategory, "Bakery", null,
  ]);
  assert.equal(fake.state.writeReceipts.size, 1);
  assert.deepEqual(revalidatePath.mock.calls.map((call) => call.arguments[0]), ["/transactions", "/dashboard", "/insights", "/settings"]);
  const normalized = { ...body, amount: "12.50", source: "Bakery", note: null };
  const matching = await POST(expenseRequest(access, normalized, expenseKey.toUpperCase()));
  assert.equal(matching.status, 201);
  assert.deepEqual((await matching.json()).data, { id });
  assert.equal(fake.state.writtenTransactions.size, 1);
  await expectFailure(await POST(expenseRequest(access, { ...body, amount: "12.51" })), 409, "IDEMPOTENCY_CONFLICT");
  const independent = await POST(expenseRequest(access, normalized, anotherExpenseKey));
  assert.equal(independent.status, 201);
  assert.notEqual((await independent.json()).data.id, id);
  fake.state.writtenTransactions.delete(id);
  fake.state.writeCategories.delete(expenseCategory);
  fake.state.writeSubcategories.clear();
  const afterDeletion = await POST(expenseRequest(access, normalized));
  assert.equal(afterDeletion.status, 201);
  assert.deepEqual((await afterDeletion.json()).data, { id });
  assert.equal(fake.state.writtenTransactions.has(id), false);
  const income = await POST(expenseRequest(access, { ...expenseBody, type: "INCOME", categoryId: incomeCategory, amount: "999999999999.99" },
    "96d61c9f-b9b4-4f4d-b268-9c73e85cb97b"));
  assert.equal(income.status, 201);
  assert.deepEqual(fake.state.writtenTransactions.get((await income.json()).data.id)?.slice(2, 4), ["INCOME", "999999999999.99"]);
});

test("foreign and incompatible classifications cannot leave receipts or transactions", async () => {
  const { POST } = await import("@/app/api/v1/transactions/route");
  const access = expenseFixture();
  fake.state.writeSubcategories.set("cforeignsub00000000000001", foreignCategory);
  const safeMessages = [];
  for (const categoryId of [foreignCategory, "cmissing00000000000000001", incomeCategory]) {
    const response = await POST(expenseRequest(access, { ...expenseBody, categoryId }));
    assert.equal(response.status, 422);
    safeMessages.push((await response.json()).error.fieldErrors.categoryId);
  }
  assert.deepEqual(safeMessages[0], safeMessages[1]);
  const tag = await POST(expenseRequest(access, { ...expenseBody, subcategoryId: "cforeignsub00000000000001" }));
  assert.equal(tag.status, 422);
  assert.ok((await tag.json()).error.fieldErrors.subcategoryId);
  assert.equal(fake.state.writeReceipts.size, 0);
  assert.equal(fake.state.writtenTransactions.size, 0);
});

test("receipt failure rolls back the expense; loss of commit acknowledgement can be retried safely", async () => {
  const { POST } = await import("@/app/api/v1/transactions/route");
  const access = expenseFixture();
  fake.failAt = "finance.receipt.insert";
  await expectFailure(await POST(expenseRequest(access)), 503, "TEMPORARILY_UNAVAILABLE");
  assert.equal(fake.state.writtenTransactions.size, 0);
  assert.equal(fake.state.writeReceipts.size, 0);
  fake.failAt = "";
  let lostAcknowledgement = false;
  fake.onStep = (step, state) => {
    if (step === "tx.afterCommit" && state.writeReceipts.size && !lostAcknowledgement) {
      lostAcknowledgement = true;
      throw new Error("Committed response withheld");
    }
  };
  await expectFailure(await POST(expenseRequest(access)), 503, "TEMPORARILY_UNAVAILABLE");
  assert.equal(lostAcknowledgement, true);
  assert.equal(fake.state.writtenTransactions.size, 1);
  revalidatePath.mock.mockImplementationOnce(() => { throw new Error("Cache refresh failed"); });
  const retry = await POST(expenseRequest(access));
  assert.equal(retry.status, 201);
  assert.equal(fake.state.writtenTransactions.has((await retry.json()).data.id), true);
  assert.equal(fake.state.writeReceipts.size, 1);
});

test("reconciliation reports a committed expense and closes an unwritten key against delayed submission", async () => {
  const { POST: create } = await import("@/app/api/v1/transactions/route");
  const { POST: reconcile } = await import("@/app/api/v1/transactions/reconcile/route");
  const access = expenseFixture();
  const held = await create(expenseRequest(access));
  assert.equal(held.status, 201);
  const { data: { id } } = await held.json();
  revalidatePath.mock.resetCalls();
  revalidatePath.mock.mockImplementationOnce(() => { throw new Error("Cache refresh failed"); });
  const recorded = await reconcile(expenseRequest(access, {}));
  assert.deepEqual((await recorded.json()).data, { status: "recorded", id });
  assert.deepEqual(revalidatePath.mock.calls.map((call) => call.arguments[0]), ["/insights"]);
  const closed = await reconcile(expenseRequest(access, {}, anotherExpenseKey));
  assert.deepEqual((await closed.json()).data, { status: "closed" });
  assert.equal(revalidatePath.mock.callCount(), 1);
  await expectFailure(await create(expenseRequest(access, expenseBody, anotherExpenseKey)), 409, "IDEMPOTENCY_CONFLICT");
  assert.equal(fake.state.writtenTransactions.size, 1);
  assert.equal(fake.state.writeReceipts.size, 2);
});

function financialRequest(route: string, token: string | null, query = "") {
  return new Request("https://app.example.invalid/api/v1/" + route + query, {
    headers: token ? { Authorization: "Bearer " + token, "x-user-id": "foreign" } : { cookie: "next-auth.session-token=fixture" },
  });
}

test("financial handlers require an enabled bearer session and complete setup before any finance query", async () => {
  const { dashboardGet, categoriesGet, transactionsGet } = await import("./financial-reads");
  const { accessToken } = sessionFixture();
  for (const [path, get] of [["dashboard", dashboardGet], ["categories", categoriesGet], ["transactions", transactionsGet]] as const) {
    await expectFailure(await get(financialRequest(path, null)), 401, "UNAUTHENTICATED");
    process.env.MOBILE_AUTH_API_ENABLED = "false";
    await expectFailure(await get(financialRequest(path, accessToken)), 503, "TEMPORARILY_UNAVAILABLE");
    process.env.MOBILE_AUTH_API_ENABLED = "true";
    fake.state.users.add("legacy");
    fake.state.sessions.get("device-a")!.userId = "legacy";
    await expectFailure(await get(financialRequest(path, accessToken)), 403, "SETUP_REQUIRED");
    fake.state.sessions.get("device-a")!.userId = userId;
  }
  assert.equal(financialGroup.mock.callCount(), 0);
  assert.equal(financialCategories.mock.callCount(), 0);
  assert.equal(financialTransactions.mock.callCount(), 0);
});

test("dashboard uses only owned account-month transactions, preserves future dates and returns exact negative net", async () => {
  const { dashboardGet } = await import("./financial-reads");
  const auth = sessionFixture();
  // UTC is still November while the owner in Auckland has entered December.
  mock.timers.setTime(Date.parse("2026-11-30T12:05:00Z"));
  const row = fake.state.sessions.get("device-a")!;
  const original = row.accessExpiresAt;
  row.accessExpiresAt = new Date("2026-12-01T10:00:00Z");
  row.absoluteExpiresAt = new Date("2026-12-02T10:00:00Z");
  financialGroup.mock.mockImplementationOnce(async () => [
    { type: "INCOME", _sum: { amount: new Prisma.Decimal("999999999999.98") } },
    { type: "EXPENSE", _sum: { amount: new Prisma.Decimal("999999999999.99") } },
  ]);
  try {
    const response = await dashboardGet(financialRequest("dashboard", auth.accessToken));
    assert.equal(response.status, 200);
    commonHeaders(response);
    assert.deepEqual(financialGroup.mock.calls[0].arguments[0], {
      by: ["type"], where: { userId, localDate: { gte: "2026-12-01", lt: "2027-01-01" } }, _sum: { amount: true },
    });
    assert.deepEqual((await response.json()).data, {
      month: "2026-12", localDate: "2026-12-01", currency: "EUR", actualIncome: "999999999999.98",
      actualExpense: "999999999999.99", netLeft: "-0.01",
    });
    const empty = await dashboardGet(financialRequest("dashboard", auth.accessToken));
    assert.equal((await empty.json()).data.netLeft, "0.00");
  } finally {
    row.accessExpiresAt = original;
    mock.timers.setTime(initialTime);
  }
});

test("category defaults exclude archives and transaction filter validation gives no ownership information", async () => {
  const { categoriesGet, transactionsGet } = await import("./financial-reads");
  const { accessToken } = sessionFixture();
  const initial = await categoriesGet(financialRequest("categories", accessToken));
  assert.equal(initial.status, 200);
  commonHeaders(initial);
  const filtered = await categoriesGet(financialRequest("categories", accessToken, "?includeArchived=true&type=EXPENSE"));
  assert.equal(filtered.status, 200);
  assert.deepEqual(financialCategories.mock.calls.map((call) => (call.arguments[0] as { where: unknown }).where), [
    { userId, type: undefined, isArchived: false }, { userId, type: "EXPENSE", isArchived: undefined },
  ]);
  for (const query of ["?type=INCOME&ty%70e=EXPENSE", "?limit=0", "?page=2", "?categoryId=%FF"]) {
    await expectFailure(await transactionsGet(financialRequest("transactions", accessToken, query)), 400, "INVALID_REQUEST");
  }
  const failures = [];
  for (const id of ["missing-category", "foreign-category"]) {
    const response = await transactionsGet(financialRequest("transactions", accessToken, "?categoryId=" + id));
    assert.equal(response.status, 422);
    failures.push((await response.json()).error.fieldErrors);
  }
  assert.deepEqual(failures[0], failures[1]);
  assert.equal(financialTransactions.mock.callCount(), 0);
});

test("transaction cursors use a strict tie-breaking tuple and reject changed scopes before listing", async () => {
  const { transactionsGet } = await import("./financial-reads");
  const { accessToken } = sessionFixture();
  const dated = new Date("2026-11-26T01:02:03.456Z");
  const row = {
    id: "row-b", type: "EXPENSE", amount: new Prisma.Decimal("5.01"), localDate: "2026-11-26", createdAt: dated,
    category: { id: "archived", type: "EXPENSE", name: "Books", isArchived: true }, subcategory: null, source: null, note: null,
  };
  financialTransactions.mock.mockImplementationOnce(async () => [row, { ...row, id: "row-a" }]);
  const response = await transactionsGet(financialRequest("transactions", accessToken, "?limit=1"));
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.items[0].amount, "5.01");
  assert.equal(data.items[0].category.isArchived, true);
  assert.equal(data.items[0].createdAt, undefined);
  assert.equal(data.month, "2026-11");
  const continueQuery = "?month=2026-11&limit=1&cursor=" + data.nextCursor;
  for (const query of [
    continueQuery.replace("2026-11", "2026-10"), continueQuery.replace("limit=1", "limit=2"),
    continueQuery + "&type=EXPENSE", continueQuery + "a", continueQuery.replace("month=2026-11&", ""),
  ]) await expectFailure(await transactionsGet(financialRequest("transactions", accessToken, query)), 400, "INVALID_CURSOR");
  assert.equal(financialTransactions.mock.callCount(), 1);
  financialTransactions.mock.mockImplementationOnce(async () => [{ ...row, id: "row-a" }]);
  const next = await transactionsGet(financialRequest("transactions", accessToken, continueQuery));
  assert.equal(next.status, 200);
  assert.equal((await next.json()).data.nextCursor, null);
  const executed = financialTransactions.mock.calls[1].arguments[0] as { cursor?: unknown; where: { AND: { OR: unknown[] }[] } };
  assert.equal(executed.cursor, undefined);
  assert.deepEqual(executed.where.AND[1].OR, [
    { localDate: { lt: row.localDate } },
    { localDate: row.localDate, createdAt: { lt: dated } },
    { localDate: row.localDate, createdAt: dated, id: { lt: "row-b" } },
  ]);
});

function post(body: BodyInit | null, headers: HeadersInit = {}, query = "") {
  const requestHeaders = new Headers({
    "Content-Type": "application/json",
    "x-vercel-forwarded-for": "192.0.2.10",
    "X-Request-Id": "caller-supplied-id",
  });
  new Headers(headers).forEach((value, name) => requestHeaders.set(name, value));
  const init: RequestInit & { duplex: "half" } = { method: "POST", body, headers: requestHeaders, duplex: "half" };
  return new Request(`https://app.example.invalid/api/v1/auth${query}`, init);
}

function commonHeaders(response: Response) {
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  const id = response.headers.get("x-request-id");
  assert.match(id ?? "", /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  return id;
}

async function expectFailure(response: Response, status: number, code: string, delay?: number) {
  assert.equal(response.status, status);
  const id = commonHeaders(response);
  assert.match(response.headers.get("content-type") ?? "", /^application\/json\b/);
  assert.equal(response.headers.get("retry-after"), delay === undefined ? null : String(delay));
  const { error, ...remainder } = await response.json();
  assert.deepEqual(remainder, {});
  assert.deepEqual(Object.keys(error).sort(), ["code", "message", "requestId"]);
  assert.equal(error.code, code);
  assert.equal(error.requestId, id);
  assert.equal(typeof error.message, "string");
  assert.doesNotMatch(error.message, /fictional|SQL|mr1\.|ma1\.|mc1\.|fixture-api/);
  return error.message as string;
}

function digest(purpose: "access" | "refresh", token: string) {
  return digestMobileToken(purpose, token) ?? assert.fail("Invalid fixture token");
}

async function me(token?: string, headers: HeadersInit = {}, query = "") {
  const { GET } = await import("@/app/api/v1/me/route");
  const requestHeaders = new Headers(headers);
  if (token) requestHeaders.set("Authorization", "Bearer " + token);
  return GET(new Request("https://app.example.invalid/api/v1/me" + query, { headers: requestHeaders }));
}

test("me uses the bearer identity alone and returns the account-local date without user or session IDs", async () => {
  const { accessToken } = sessionFixture();
  const response = await me(accessToken, { cookie: "next-auth.session-token=other", "x-user-id": "legacy" });
  assert.equal(response.status, 200);
  commonHeaders(response);
  assert.deepEqual(accountLookup.mock.calls.map((call) => call.arguments[0].where.id), [userId]);
  const { getLocalDateInTimeZone } = await import("@/lib/dates/time-zone");
  const date = getLocalDateInTimeZone("Pacific/Auckland", at());
  assert.deepEqual(await response.json(), { data: {
    currency: "EUR", timeZone: "Pacific/Auckland", hasCompletedSetup: true, setupStatus: "COMPLETE",
    currentMonth: date.slice(0, 7), localDate: date,
  } });
  await expectFailure(await me(accessToken, {}, "?userId=legacy"), 400, "INVALID_REQUEST");
  assert.equal(accountLookup.mock.callCount(), 1);
});

test("me stays available before setup and rejects a revoked session, cookies and ambiguous bearer credentials", async () => {
  const { accessToken } = sessionFixture();
  for (const [id, status, zone] of [["legacy", "TIME_ZONE_REQUIRED", null],
    ["incomplete", "SETUP_REQUIRED", "America/Los_Angeles"]] as const) {
    fake.state.users.add(id);
    fake.state.sessions.get("device-a")!.userId = id;
    const response = await me(accessToken);
    const data = (await response.json()).data;
    assert.equal(response.status, 200);
    assert.equal(data.setupStatus, status);
    assert.equal(data.timeZone, zone);
    if (zone === null) {
      assert.equal(data.localDate, null);
      assert.equal(data.currentMonth, null);
    }
  }
  fake.state.sessions.get("device-a")!.revokedAt = at();
  await expectFailure(await me(accessToken), 401, "UNAUTHENTICATED");
  await expectFailure(await me(undefined, { cookie: "next-auth.session-token=fixture" }), 401, "UNAUTHENTICATED");
  await expectFailure(await me(undefined, { authorization: `Bearer ${accessToken}, Bearer ${accessToken}` }), 401, "UNAUTHENTICATED");
  assert.equal(accountLookup.mock.callCount(), 2);
  process.env.MOBILE_AUTH_API_ENABLED = "false";
  await expectFailure(await me(accessToken), 503, "TEMPORARILY_UNAVAILABLE");
  assert.equal(accountLookup.mock.callCount(), 2);
  const { HEAD, OPTIONS } = await import("@/app/api/v1/me/route");
  assert.equal(OPTIONS().headers.get("allow"), "GET");
  const head = HEAD();
  assert.equal(head.status, 405);
  assert.equal(await head.text(), "");
});

test("the private ingress requires its own trusted source and never accepts forwarded IP as a fallback", async () => {
  delete process.env.VERCEL;
  const key = "a".repeat(64);
  process.env.MOBILE_AUTH_PRIVATE_PROXY_KEY = key;
  const { accessToken } = sessionFixture();
  const trusted = { "x-cashcontour-ingress": key, "x-cashcontour-tailnet-source": "operator@example.invalid" };
  await expectFailure(await me(accessToken, { "x-vercel-forwarded-for": "192.0.2.10" }), 503, "TEMPORARILY_UNAVAILABLE");
  await expectFailure(await me(accessToken, { ...trusted, "x-cashcontour-ingress": key + ", " + key }), 503, "TEMPORARILY_UNAVAILABLE");
  await expectFailure(await me(accessToken, { ...trusted, "x-cashcontour-tailnet-source": "a@b, c@d" }), 503, "TEMPORARILY_UNAVAILABLE");
  assert.equal((await me(accessToken, trusted)).status, 200);
  assert.equal((await challengeRoute.POST(post("{}", trusted))).status, 200);
  delete process.env.MOBILE_AUTH_PRIVATE_PROXY_KEY;
  await expectFailure(await me(accessToken, trusted), 503, "TEMPORARILY_UNAVAILABLE");
  process.env.MOBILE_AUTH_PRIVATE_PROXY_KEY = key;
  process.env.VERCEL = "1";
  await expectFailure(await me(accessToken, trusted), 503, "TEMPORARILY_UNAVAILABLE");
});

function challengeFixture(expiresAt = at(4 * minute)) {
  const id = createMobileChallengeId();
  fake.state.challenges.set(id, {
    id, nonceDigest: digestMobileNonce(nonce) ?? assert.fail("Invalid fixture nonce"),
    createdAt: at(-minute), expiresAt, consumedAt: null,
  });
  return id;
}

function googleToken(overrides: Record<string, unknown> = {}, valid = true) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ kid, alg: "RS256" });
  const payload = encode({
    iss: "https://accounts.google.com", sub: subject, aud: audience, azp: presenter, nonce,
    iat: initialTime / 1000 - 1, exp: initialTime / 1000 + 60, ...overrides,
  });
  const input = `${header}.${payload}`;
  const signature = sign("RSA-SHA256", Buffer.from(input), keys.privateKey);
  if (!valid) signature[0] ^= 1;
  return `${input}.${signature.toString("base64url")}`;
}

function sessionFixture(id = "device-a", {
  refreshExpiry = at(14 * day), deadline = at(30 * day), accessExpiry = at(10 * minute), revokedAt = null,
}: { refreshExpiry?: Date; deadline?: Date; accessExpiry?: Date; revokedAt?: Date | null } = {}) {
  const accessToken = createMobileToken("access");
  const refreshToken = createMobileToken("refresh");
  const tokenDigest = digest("refresh", refreshToken);
  const key = digestKey(tokenDigest);
  fake.state.sessions.set(id, {
    id, userId, createdAt: at(-day), absoluteExpiresAt: deadline, accessExpiresAt: accessExpiry,
    accessTokenDigest: digest("access", accessToken), revokedAt,
  });
  fake.state.refresh.set(key, { sessionId: id, tokenDigest, issuedAt: at(-minute), expiresAt: refreshExpiry, consumedAt: null });
  return { accessToken, refreshToken, key };
}

function exchange(challengeId: string, idToken = googleToken()) {
  return exchangeRoute.POST(post(JSON.stringify({ challengeId, idToken })));
}

function withRefreshToken(route: typeof refreshRoute | typeof logoutRoute, refreshToken: string) {
  return route.POST(post(JSON.stringify({ refreshToken })));
}

function ratePolicies() {
  return Array.from(fake.state.buckets.values(), ({ policy }) => policy).sort();
}

const pilotOwner = "caaaaaaaaaaaaaaaaaaaaaaaa";

function enableProductionPilot() {
  process.env.VERCEL_ENV = "production";
  process.env.MOBILE_AUTH_PRODUCTION_INGRESS = "vercel";
  process.env.MOBILE_PILOT_OWNER_USER_ID = pilotOwner;
  process.env.GOOGLE_CLIENT_ID = "100000000003-existing-web.apps.googleusercontent.com";
  fake.state.users.add(pilotOwner);
}

function pilotRequest(body?: object, headers?: HeadersInit, origin = "https://www.cashcontour.com") {
  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has("x-vercel-forwarded-for")) requestHeaders.set("x-vercel-forwarded-for", "192.0.2.10");
  if (body) requestHeaders.set("Content-Type", "application/json");
  return new Request(origin + "/api/v1/test", {
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    headers: requestHeaders,
  });
}

test("production requires the pilot account, verified ingress and separate Google and signing settings", async () => {
  enableProductionPilot();
  const env: Record<string, string | undefined> = process.env;
  for (const [key, rejected] of [
    ["MOBILE_PILOT_OWNER_USER_ID", undefined],
    ["MOBILE_PILOT_OWNER_USER_ID", "all"],
    ["MOBILE_AUTH_PRODUCTION_INGRESS", undefined],
    ["MOBILE_AUTH_PRIVATE_PROXY_KEY", "a".repeat(64)],
    ["GOOGLE_CLIENT_ID", undefined],
    ["MOBILE_GOOGLE_AUDIENCE", undefined],
    ["MOBILE_GOOGLE_AUDIENCE", process.env.GOOGLE_CLIENT_ID!],
    ["MOBILE_GOOGLE_ALLOWED_PRESENTERS", undefined],
    ["MOBILE_GOOGLE_ALLOWED_PRESENTERS", process.env.GOOGLE_CLIENT_ID!],
    ["MOBILE_RATE_LIMIT_KEY_SECRET", undefined],
    ["MOBILE_RATE_LIMIT_KEY_SECRET", "invalid"],
    ["MOBILE_TRANSACTION_CURSOR_SECRET", undefined],
    ["MOBILE_TRANSACTION_CURSOR_SECRET", "invalid"],
    ["MOBILE_TRANSACTION_CURSOR_SECRET", process.env.MOBILE_RATE_LIMIT_KEY_SECRET!],
    ["NEXTAUTH_SECRET", process.env.MOBILE_RATE_LIMIT_KEY_SECRET!],
    ["NEXTAUTH_SECRET", process.env.MOBILE_TRANSACTION_CURSOR_SECRET!],
    ["GOOGLE_CLIENT_SECRET", process.env.MOBILE_RATE_LIMIT_KEY_SECRET!],
    ["GOOGLE_CLIENT_SECRET", process.env.MOBILE_TRANSACTION_CURSOR_SECRET!],
    ["VERCEL_ENV", undefined],
    ["VERCEL_ENV", "preview"],
    ["VERCEL", undefined],
    ["VERCEL", "0"],
  ] as const) {
    const previous = env[key];
    if (rejected === undefined) delete env[key];
    else env[key] = rejected;
    await expectFailure(await challengeRoute.POST(pilotRequest({})), 503, "TEMPORARILY_UNAVAILABLE");
    if (previous === undefined) delete env[key];
    else env[key] = previous;
  }
  await expectFailure(await challengeRoute.POST(pilotRequest({}, {}, "https://alias.vercel.app")), 503, "TEMPORARILY_UNAVAILABLE");
  await expectFailure(await challengeRoute.POST(pilotRequest({}, { "x-vercel-forwarded-for": "bad" })), 503, "TEMPORARILY_UNAVAILABLE");
  await expectFailure(await challengeRoute.POST(pilotRequest({}, { Authorization: "opaque" })), 400, "INVALID_REQUEST");
  assert.equal(fake.poolCalls, 0);
  assert.equal((await challengeRoute.POST(pilotRequest({}))).status, 200);
});

test("production approves the existing owner for exchange, read and refresh and denies another linked account", async () => {
  enableProductionPilot();
  const { accessToken, refreshToken } = sessionFixture();
  const denied = challengeFixture();
  await expectFailure(await exchangeRoute.POST(pilotRequest({ challengeId: denied, idToken: googleToken() })), 403, "WEB_ACCOUNT_REQUIRED");
  assert.equal(fake.state.sessions.size, 1);
  assert.ok(fake.state.challenges.get(denied)?.consumedAt);

  const { GET } = await import("@/app/api/v1/me/route");
  const transactionRoute = await import("@/app/api/v1/transactions/route");
  const authorization = { Authorization: "Bearer " + accessToken };
  await expectFailure(await GET(pilotRequest(undefined, authorization)), 401, "UNAUTHENTICATED");
  await expectFailure(await refreshRoute.POST(pilotRequest({ refreshToken })), 401, "UNAUTHENTICATED");
  await expectFailure(await transactionRoute.POST(pilotRequest(expenseBody, {
    ...authorization, "Idempotency-Key": expenseKey,
  })), 401, "UNAUTHENTICATED");
  assert.equal(fake.trace.includes("finance.receipt.read"), false);
  assert.equal(accountLookup.mock.callCount(), 0);

  fake.state.accounts.set(subject, pilotOwner);
  const tokens = await readTokens(await exchangeRoute.POST(pilotRequest({
    challengeId: challengeFixture(), idToken: googleToken(),
  })));
  const header = "Bearer " + tokens.accessToken;
  const result = await requireMobileBearer(pilotRequest(undefined, { Authorization: header }));
  assert.equal(result.status, "authenticated");
  if (result.status === "authenticated") assert.equal(result.identity.userId, pilotOwner);
  const ambiguous = await requireMobileBearer(pilotRequest(undefined, { Authorization: header + ", " + header }));
  assert.equal(ambiguous.status, "rejected");
  if (ambiguous.status === "rejected") await expectFailure(ambiguous.response, 401, "UNAUTHENTICATED");
  await readTokens(await refreshRoute.POST(pilotRequest({ refreshToken: tokens.refreshToken })));
});

test("the production origin cannot be served by an unrestricted preview or incomplete Vercel environment", async () => {
  const { accessToken } = sessionFixture();
  const headers = { Authorization: "Bearer " + accessToken };
  for (const environment of ["preview", undefined]) {
    if (environment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = environment;
    const result = await requireMobileBearer(pilotRequest(undefined, headers));
    assert.ok(result.status === "rejected");
    await expectFailure(result.response, 503, "TEMPORARILY_UNAVAILABLE");
    await expectFailure(await challengeRoute.POST(pilotRequest({})), 503, "TEMPORARILY_UNAVAILABLE");
  }
  assert.equal(fake.poolCalls, 0);
});

async function readTokens(response: Response) {
  assert.equal(response.status, 200);
  commonHeaders(response);
  const { data, ...remainder } = await response.json();
  assert.deepEqual(remainder, {});
  assert.deepEqual(Object.keys(data).sort(), ["accessToken", "accessTokenExpiresAt", "refreshToken", "refreshTokenExpiresAt"]);
  assert.ok(digestMobileToken("access", data.accessToken));
  assert.ok(digestMobileToken("refresh", data.refreshToken));
  return data as { accessToken: string; accessTokenExpiresAt: string; refreshToken: string; refreshTokenExpiresAt: string };
}

test("missing and non-exact enablement values stop every handler and bearer guard before request inspection", async () => {
  for (const flag of [undefined, "", "false", "True", "true ", "1"]) {
    if (flag === undefined) delete process.env.MOBILE_AUTH_API_ENABLED;
    else process.env.MOBILE_AUTH_API_ENABLED = flag;
    const request = post("unread", { "x-mobile-auth-api-enabled": "true" }, "?enabled=true");
    const unexpectedRead = () => assert.fail("A disabled route inspected request data");
    Object.defineProperties(request, { body: { get: unexpectedRead }, headers: { get: unexpectedRead } });
    for (const route of routes) {
      await expectFailure(await route.POST(request), 503, "TEMPORARILY_UNAVAILABLE");
    }
    const result = await requireMobileBearer(request);
    assert.ok(result.status === "rejected");
    await expectFailure(result.response, 503, "TEMPORARILY_UNAVAILABLE");
  }
  assert.deepEqual(fake.trace, []);
  assert.equal(fake.poolCalls, 0);
});

test("web NextAuth configuration imports without mobile configuration", async () => {
  for (const key of ["MOBILE_AUTH_API_ENABLED", "MOBILE_RATE_LIMIT_KEY_SECRET", "MOBILE_GOOGLE_AUDIENCE", "MOBILE_GOOGLE_ALLOWED_PRESENTERS"]) {
    delete process.env[key];
  }
  process.env.GOOGLE_CLIENT_ID = "fixture-web-id";
  process.env.GOOGLE_CLIENT_SECRET = "fixture-web-secret";
  process.env.NEXTAUTH_SECRET = "fixture-nextauth-secret";
  const { authOptions } = await import("@/lib/auth/options");
  assert.equal(authOptions.session?.strategy, "jwt");
  assert.equal(authOptions.providers[0].id, "google");
});

test("routes are Node-only and dynamic, and method errors carry no-store without auth work", async () => {
  for (const route of routes) {
    assert.equal(route.runtime, "nodejs");
    assert.equal(route.dynamic, "force-dynamic");
    const response = route.OPTIONS();
    assert.equal(response.headers.get("allow"), "POST");
    await expectFailure(response, 405, "METHOD_NOT_ALLOWED");
    await expectFailure(await route.POST(new Request("https://app.example.invalid")), 405, "METHOD_NOT_ALLOWED");
  }
  assert.deepEqual(fake.trace, []);
});

test("strict requests reject malformed JSON, unsafe or duplicate root members and non-object values", async () => {
  for (const body of ["", "{", "null", "0", "true", "[]", '"text"', '{"source":"fake"}', '{"__proto__":{}}', '{"toString":"fake"}']) {
    await expectFailure(await challengeRoute.POST(post(body)), 400, "INVALID_REQUEST");
  }
  for (const body of ['{}', '{"refreshToken":42}', '{"refreshToken":[]}', '{"refreshToken":{}}',
    '{"refreshToken":"first","refreshToken":"second"}', '{"refreshToken":"first","refresh\\u0054oken":"second"}']) {
    await expectFailure(await refreshRoute.POST(post(body)), 400, "INVALID_REQUEST");
  }
  for (const body of ['{}', '{"challengeId":"one","challengeId":"two","idToken":"t"}', '{"challengeId":"one","idToken":[]}']) {
    await expectFailure(await exchangeRoute.POST(post(body)), 400, "INVALID_REQUEST");
  }
  const wrongUtf8 = Uint8Array.from([0x7b, 0xff, 0x7d]);
  await expectFailure(await challengeRoute.POST(post(wrongUtf8)), 400, "INVALID_REQUEST");
  await expectFailure(await challengeRoute.POST(post("{}", {}, "?source=override")), 400, "INVALID_REQUEST");
  assert.deepEqual(fake.trace, []);
});

test("strict financial JSON rejects decoded duplicate members at every nesting level", async () => {
  const { parseApiJsonObject } = await import("./json-request");
  for (const body of [
    '{"transaction":{"amount":"0.01","amou\\u006et":"100.00"}}',
    '{"renamed":[{"id":"one","name":"First","name":"Second"}]}',
  ]) {
    assert.deepEqual(await parseApiJsonObject(post(body)), { ok: false, code: "INVALID_REQUEST" });
  }
  const distinct = { transaction: { amount: "0.01" }, renamed: [{ id: "one", name: "First" }, { id: "two", name: "Second" }] };
  assert.deepEqual(await parseApiJsonObject(post(JSON.stringify(distinct))), { ok: true, value: distinct });
});

test("media type and content encoding are explicit, and unsupported representations are never read", async () => {
  const representations: HeadersInit[] = [
    { "content-type": "text/plain" }, { "content-type": "application/json; charset=utf-16" },
    { "content-type": "application/json; unknown=value" }, { "content-encoding": "gzip" },
    { "content-encoding": "identity, identity" },
  ];
  for (const headers of representations) {
    const request = post("{}", headers);
    Object.defineProperty(request, "body", { get: () => assert.fail("Unsupported body was read") });
    await expectFailure(await challengeRoute.POST(request), 415, "UNSUPPORTED_MEDIA_TYPE");
  }
  const missingType = post(null);
  missingType.headers.delete("content-type");
  await expectFailure(await challengeRoute.POST(missingType), 415, "UNSUPPORTED_MEDIA_TYPE");
  assert.deepEqual(fake.trace, []);
  assert.equal((await challengeRoute.POST(post("{}", {
    "content-type": 'Application/JSON; charset="UTF-8"', "content-encoding": "identity",
  }))).status, 200);
});

test("the 16 KiB limit is enforced before reading a large declaration and during actual streamed reads", async () => {
  const declared = post("{}", { "content-length": String(limit + 1) });
  Object.defineProperty(declared, "body", { get: () => assert.fail("Oversized declaration read the body") });
  await expectFailure(await challengeRoute.POST(declared), 413, "REQUEST_TOO_LARGE");

  for (const headers of [new Headers(), new Headers({ "content-length": "2" })]) {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(limit));
        controller.enqueue(Uint8Array.of(0x20));
      },
      cancel() { cancelled = true; },
    });
    await expectFailure(await challengeRoute.POST(post(stream, headers)), 413, "REQUEST_TOO_LARGE");
    assert.equal(cancelled, true);
  }
  for (const length of ["-1", "2, 2", "1e1", "1"]) {
    await expectFailure(await challengeRoute.POST(post("{}", { "content-length": length })), 400, "INVALID_REQUEST");
  }
  assert.deepEqual(fake.trace, []);
  assert.equal((await challengeRoute.POST(post("{}".padEnd(limit), {
    "content-length": String(limit),
  }))).status, 200);
});

test("multibyte bodies count bytes and preserve the exact size boundary", async () => {
  const empty = '{"refreshToken":""}';
  const padding = "é".repeat(Math.floor((limit - Buffer.byteLength(empty)) / 2));
  const exact = JSON.stringify({ refreshToken: padding }) + " ".repeat((limit - Buffer.byteLength(empty)) % 2);
  assert.equal(Buffer.byteLength(exact), limit);
  await expectFailure(await refreshRoute.POST(post(exact)), 401, "UNAUTHENTICATED");
  await expectFailure(await refreshRoute.POST(post(exact + " ")), 413, "REQUEST_TOO_LARGE");
  assert.deepEqual(fake.trace, []);
});

test("trusted source succeeds before durable challenge creation and response fields are minimal", async () => {
  const response = await challengeRoute.POST(post("{}"));
  assert.equal(response.status, 200);
  const id = commonHeaders(response);
  const { data } = await response.json();
  assert.deepEqual(Object.keys(data).sort(), ["challengeId", "expiresAt", "nonce"]);
  assert.equal(data.expiresAt, at(5 * minute).toISOString());
  assert.ok(fake.state.challenges.has(data.challengeId));
  assert.ok(fake.trace.indexOf("rate.bucket.create") < fake.trace.indexOf("tx.commit"));
  assert.ok(fake.trace.indexOf("tx.commit") < fake.trace.indexOf("challenge.create"));
  assert.deepEqual(ratePolicies(), ["challenge_source"]);
  assert.notEqual(commonHeaders(await challengeRoute.POST(post("{}"))), id);
});

test("source boundary, rate configuration, database and capacity failures stop challenges", async () => {
  const untrusted = post("{}", { "x-forwarded-for": "192.0.2.30" });
  untrusted.headers.delete("x-vercel-forwarded-for");
  await expectFailure(await challengeRoute.POST(untrusted), 503, "TEMPORARILY_UNAVAILABLE");
  delete process.env.MOBILE_RATE_LIMIT_KEY_SECRET;
  await expectFailure(await challengeRoute.POST(post("{}")), 500, "INTERNAL_ERROR");
  process.env.MOBILE_RATE_LIMIT_KEY_SECRET = Buffer.alloc(32, 73).toString("base64url");
  fake.failAt = "rate.capacity.lock";
  await expectFailure(await challengeRoute.POST(post("{}")), 503, "TEMPORARILY_UNAVAILABLE");
  fake.failAt = "";
  fake.state.bucketCount = 10_000;
  await expectFailure(await challengeRoute.POST(post("{}")), 503, "TEMPORARILY_UNAVAILABLE", 5);
  assert.equal(fake.state.challenges.size, 0);
  assert.equal(fake.trace.includes("challenge.create"), false);
});

test("challenge source rejection reports a retry delay without allocating another challenge", async () => {
  for (let i = 0; i < 10; i++) assert.equal((await challengeRoute.POST(post("{}"))).status, 200);
  await expectFailure(await challengeRoute.POST(post("{}")), 429, "RATE_LIMITED", 60);
  assert.equal(fake.state.challenges.size, 10);
});

test("exchange commits source and challenge budgets before Google and serializes only the documented tokens", async () => {
  const id = challengeFixture();
  const data = await readTokens(await exchange(id));
  assert.equal(data.accessTokenExpiresAt, at(10 * minute).toISOString());
  assert.equal(data.refreshTokenExpiresAt, at(14 * day).toISOString());
  assert.deepEqual(ratePolicies(), ["exchange_challenge", "exchange_source"]);
  const beforeGoogle = fake.trace.slice(0, fake.trace.indexOf("google.keys"));
  assert.equal(beforeGoogle.filter((step) => step === "tx.commit").length, 3);
  assert.equal(beforeGoogle.includes("challenge.lock"), false);
  assert.deepEqual(fake.state.challenges.get(id)?.consumedAt, at());
});

test("invalid proofs and nonces consume admission but leave a live challenge unconsumed, and saturation skips Google", async () => {
  const id = challengeFixture();
  for (let i = 0; i < 5; i++) {
    const token = i % 2 === 0 ? googleToken({}, false) : googleToken({ nonce: "cd".repeat(32) });
    await expectFailure(await exchange(id, token), 401, "GOOGLE_AUTH_FAILED");
  }
  await expectFailure(await exchange(id), 429, "RATE_LIMITED", 240);
  assert.equal(fake.trace.filter((step) => step === "google.keys").length, 5);
  assert.equal(fake.state.challenges.get(id)?.consumedAt, null);
  assert.equal(fake.state.sessions.size, 0);
});

test("unknown, expired and consumed challenges allocate no challenge bucket and cannot invoke Google", async () => {
  const consumed = challengeFixture();
  const entry = fake.state.challenges.get(consumed);
  assert.ok(entry);
  entry.consumedAt = at();
  for (const id of [createMobileChallengeId(), challengeFixture(at()), consumed, "malformed"]) {
    await expectFailure(await exchange(id), 401, "GOOGLE_AUTH_FAILED");
  }
  assert.deepEqual(ratePolicies(), ["exchange_source"]);
  assert.equal(fake.trace.includes("challenge.read"), false);
  assert.equal(fake.trace.includes("google.keys"), false);
});

test("exchange source rejection skips challenge admission and Google", async () => {
  for (let i = 0; i < 20; i++) {
    await expectFailure(await exchange(createMobileChallengeId()), 401, "GOOGLE_AUTH_FAILED");
  }
  const id = challengeFixture();
  const probes = fake.trace.filter((step) => step === "rate.challenge.read").length;
  await expectFailure(await exchange(id), 429, "RATE_LIMITED", 60);
  assert.equal(fake.trace.filter((step) => step === "rate.challenge.read").length, probes);
  assert.equal(fake.trace.includes("google.keys"), false);
});

test("unlinked Google identity returns the web-account error after consumption commits", async () => {
  const id = challengeFixture();
  await expectFailure(await exchange(id, googleToken({ sub: "fixture-unlinked" })), 403, "WEB_ACCOUNT_REQUIRED");
  assert.deepEqual(fake.state.challenges.get(id)?.consumedAt, at());
  await expectFailure(await exchange(id), 401, "GOOGLE_AUTH_FAILED");
  assert.equal(fake.state.sessions.size, 0);
});

test("exchange maps Google configuration and provider failures safely and leaves the challenge live", async () => {
  const id = challengeFixture();
  delete process.env.MOBILE_GOOGLE_AUDIENCE;
  await expectFailure(await exchange(id), 500, "INTERNAL_ERROR");
  process.env.MOBILE_GOOGLE_AUDIENCE = audience;
  googleUnavailable = true;
  await expectFailure(await exchange(id), 503, "TEMPORARILY_UNAVAILABLE");
  assert.equal(fake.state.challenges.get(id)?.consumedAt, null);
});

test("refresh commits source first and uses one session bucket across ten rotations", async () => {
  const initial = sessionFixture();
  let current = initial.refreshToken;
  for (let i = 0; i < 10; i++) {
    const tokens = await readTokens(await withRefreshToken(refreshRoute, current));
    current = tokens.refreshToken;
  }
  assert.deepEqual(ratePolicies(), ["refresh_session", "refresh_source"]);
  assert.equal(fake.trace.filter((step) => step === "tx.begin").length, 20);
  assert.ok(fake.trace.indexOf("tx.commit") < fake.trace.indexOf("refresh.candidate"));
  assert.ok(fake.trace.indexOf("refresh.reread") < fake.trace.lastIndexOf("rate.bucket.lock"));
  await expectFailure(await withRefreshToken(refreshRoute, current), 429, "RATE_LIMITED", 60);
  assert.equal(fake.state.refresh.get(digestKey(digest("refresh", current)))?.consumedAt, null);

  const other = sessionFixture("device-b");
  const replay = await expectFailure(await withRefreshToken(refreshRoute, initial.refreshToken), 401, "UNAUTHENTICATED");
  assert.deepEqual(fake.state.sessions.get("device-a")?.revokedAt, at());
  assert.equal(fake.state.sessions.get("device-b")?.revokedAt, null);
  const unknown = await expectFailure(await withRefreshToken(refreshRoute, createMobileToken("refresh")), 401, "UNAUTHENTICATED");
  assert.equal(replay, unknown);
  await readTokens(await withRefreshToken(refreshRoute, other.refreshToken));
});

test("expired and unknown refresh credentials never allocate a session bucket", async () => {
  const old = sessionFixture("expired", { refreshExpiry: at() });
  const revoked = sessionFixture("revoked", { revokedAt: at() });
  for (const token of [old.refreshToken, revoked.refreshToken, createMobileToken("refresh"), old.accessToken]) {
    await expectFailure(await withRefreshToken(refreshRoute, token), 401, "UNAUTHENTICATED");
  }
  assert.deepEqual(ratePolicies(), ["refresh_source"]);
  assert.equal(fake.trace.includes("refresh.consume"), false);
});

test("source exhaustion short-circuits refresh without probing credentials", async () => {
  for (let i = 0; i < 30; i++) {
    await expectFailure(await withRefreshToken(refreshRoute, createMobileToken("refresh")), 401, "UNAUTHENTICATED");
  }
  const current = sessionFixture();
  const probes = fake.trace.filter((step) => step === "refresh.candidate").length;
  await expectFailure(await withRefreshToken(refreshRoute, current.refreshToken), 429, "RATE_LIMITED", 60);
  assert.equal(fake.trace.filter((step) => step === "refresh.candidate").length, probes);
});

test("either expiry while waiting for admission charges the attempt without consuming the credential", async () => {
  // Exercise the absolute check independently of a refresh row's own expiry.
  for (const expiring of [{ refreshExpiry: at(1) }, { deadline: at(1), accessExpiry: at(1) }]) {
    resetLifecycleTestDatabase();
    fake.state.users.add(userId);
    const current = sessionFixture("waiting", expiring);
    fake.onStep = (step) => {
      if (step === "rate.bucket.lock" && fake.trace.includes("session.lock")) fake.now = initialTime + 1;
    };
    await expectFailure(await withRefreshToken(refreshRoute, current.refreshToken), 401, "UNAUTHENTICATED");
    assert.deepEqual(ratePolicies(), ["refresh_session", "refresh_source"]);
    assert.equal(fake.state.refresh.get(current.key)?.consumedAt, null);
    assert.equal(fake.trace.includes("session.rotate"), false);
    assert.equal(fake.trace.filter((step) => step === "tx.commit").length, 2);
  }
});

test("rotation timestamps use the database time sampled after rate admission", async () => {
  const current = sessionFixture();
  fake.onStep = (step) => {
    if (step === "rate.bucket.create" && fake.trace.includes("session.lock")) fake.now = initialTime + 42;
  };
  const tokens = await readTokens(await withRefreshToken(refreshRoute, current.refreshToken));
  assert.equal(tokens.accessTokenExpiresAt, at(10 * minute + 42).toISOString());
  assert.equal(tokens.refreshTokenExpiresAt, at(14 * day + 42).toISOString());
  assert.deepEqual(fake.state.refresh.get(current.key)?.consumedAt, at(42));
});

test("a direct refresh caller enforces the session limiter, with no nested transaction or fail-open", async () => {
  const current = sessionFixture();
  delete process.env.MOBILE_RATE_LIMIT_KEY_SECRET;
  assert.deepEqual(await rotateMobileRefresh(current.refreshToken), { status: "configuration_error" });
  assert.equal(fake.state.refresh.get(current.key)?.consumedAt, null);
  process.env.MOBILE_RATE_LIMIT_KEY_SECRET = Buffer.alloc(32, 73).toString("base64url");
  fake.failAt = "rate.capacity.update";
  assert.deepEqual(await rotateMobileRefresh(current.refreshToken), { status: "database_unavailable" });
  assert.deepEqual(ratePolicies(), []);
  assert.equal(fake.state.refresh.get(current.key)?.consumedAt, null);
  assert.equal(fake.trace.filter((step) => step === "tx.begin").length, 2);
  assert.equal(fake.trace.includes("refresh.consume"), false);
});

test("session capacity failure issues no tokens and cannot suppress a recognized replay", async () => {
  const current = sessionFixture();
  fake.state.bucketCount = 9_999;
  await expectFailure(await withRefreshToken(refreshRoute, current.refreshToken), 503, "TEMPORARILY_UNAVAILABLE", 5);
  assert.deepEqual(ratePolicies(), ["refresh_source"]);
  const old = fake.state.refresh.get(current.key);
  assert.ok(old);
  assert.equal(old.consumedAt, null);

  old.consumedAt = at(-1);
  await expectFailure(await withRefreshToken(refreshRoute, current.refreshToken), 401, "UNAUTHENTICATED");
  assert.deepEqual(fake.state.sessions.get("device-a")?.revokedAt, at());
  assert.deepEqual(ratePolicies(), ["refresh_source"]);
});

test("failed rotation rolls back session admission and an ambiguous commit yields no successful response", async () => {
  const current = sessionFixture();
  fake.failAt = "session.rotate";
  await expectFailure(await withRefreshToken(refreshRoute, current.refreshToken), 503, "TEMPORARILY_UNAVAILABLE");
  assert.deepEqual(ratePolicies(), ["refresh_source"]);
  assert.equal(fake.state.refresh.get(current.key)?.consumedAt, null);
  assert.equal(fake.state.refresh.size, 1);

  fake.failAt = "";
  fake.trace.length = 0;
  fake.onStep = (step) => {
    if (step === "session.rotate") fake.failAt = "tx.afterCommit";
  };
  await expectFailure(await withRefreshToken(refreshRoute, current.refreshToken), 503, "TEMPORARILY_UNAVAILABLE");
  assert.deepEqual(fake.state.refresh.get(current.key)?.consumedAt, at());
  assert.deepEqual(ratePolicies(), ["refresh_session", "refresh_source"]);
  assert.equal(fake.trace.filter((step) => step === "tx.begin").length, 2);
});

test("logout is idempotent for current, rotated, absent and absolutely expired sessions", async () => {
  const current = sessionFixture();
  const rotated = sessionFixture("device-b");
  const unrelated = sessionFixture("device-c");
  const expired = sessionFixture("expired", { deadline: at(), accessExpiry: at(), refreshExpiry: at() });
  await readTokens(await withRefreshToken(refreshRoute, rotated.refreshToken));

  for (const token of [current.refreshToken, current.refreshToken, rotated.refreshToken, expired.refreshToken, createMobileToken("refresh")]) {
    const response = await withRefreshToken(logoutRoute, token);
    assert.equal(response.status, 204);
    commonHeaders(response);
    assert.equal(response.headers.get("content-type"), null);
    assert.equal(response.body, null);
    assert.equal(await response.text(), "");
  }
  assert.deepEqual(fake.state.sessions.get("device-a")?.revokedAt, at());
  assert.deepEqual(fake.state.sessions.get("device-b")?.revokedAt, at());
  assert.equal(fake.state.sessions.get("device-c")?.revokedAt, null);
  await expectFailure(await withRefreshToken(logoutRoute, unrelated.accessToken), 400, "INVALID_REQUEST");
  fake.failAt = "session.revoke";
  await expectFailure(await withRefreshToken(logoutRoute, unrelated.refreshToken), 503, "TEMPORARILY_UNAVAILABLE");
});

test("logout rate-limit rejection never attempts session revocation", async () => {
  for (let i = 0; i < 30; i++) {
    assert.equal((await withRefreshToken(logoutRoute, createMobileToken("refresh"))).status, 204);
  }
  const current = sessionFixture();
  const probes = fake.trace.filter((step) => step === "refresh.candidate").length;
  await expectFailure(await withRefreshToken(logoutRoute, current.refreshToken), 429, "RATE_LIMITED", 60);
  assert.equal(fake.trace.filter((step) => step === "refresh.candidate").length, probes);
  assert.equal(fake.state.sessions.get("device-a")?.revokedAt, null);
});

test("bearer guard accepts one canonical access token and queries again after revocation", async () => {
  const current = sessionFixture();
  const request = new Request("https://app.example.invalid", {
    headers: { authorization: `bEaReR  ${current.accessToken}`, "x-request-id": "caller-supplied-id" },
  });
  const result = await requireMobileBearer(request);
  assert.ok(result.status === "authenticated");
  assert.deepEqual(result.identity, { userId, sessionId: "device-a" });
  assert.notEqual(result.requestId, "caller-supplied-id");
  const row = fake.state.sessions.get("device-a");
  assert.ok(row);
  row.revokedAt = at();
  const next = await requireMobileBearer(request);
  assert.ok(next.status === "rejected");
  assert.equal(next.response.headers.get("www-authenticate"), "Bearer");
  await expectFailure(next.response, 401, "UNAUTHENTICATED");
  assert.equal(fake.trace.filter((step) => step === "access.read").length, 2);
});

test("bearer guard rejects missing, wrong-purpose, ambiguous and extra credentials without cookie fallback", async () => {
  const current = sessionFixture();
  for (const header of [null, `Basic ${current.accessToken}`, `Bearer ${current.refreshToken}`,
    `Bearer ${createMobileChallengeId()}`, `Bearer ${current.accessToken}, Bearer ${current.accessToken}`,
    `Bearer ${current.accessToken} extra`, `Bearer\t${current.accessToken}`]) {
    const headers = new Headers({ cookie: `next-auth.session-token=${current.accessToken}` });
    if (header !== null) headers.set("authorization", header);
    const result = await requireMobileBearer(new Request(`https://app.example.invalid/?accessToken=${current.accessToken}`, { headers }));
    assert.ok(result.status === "rejected");
    assert.equal(result.response.headers.get("www-authenticate"), "Bearer");
    await expectFailure(result.response, 401, "UNAUTHENTICATED");
  }
  assert.deepEqual(fake.trace, []);
});

test("bearer expiry returns a challenge and database outages remain service errors", async () => {
  const { accessToken } = sessionFixture("expired", { accessExpiry: at() });
  const request = new Request("https://app.example.invalid", { headers: { authorization: `Bearer ${accessToken}` } });
  const expired = await requireMobileBearer(request);
  assert.ok(expired.status === "rejected");
  assert.equal(expired.response.headers.get("www-authenticate"), "Bearer");
  await expectFailure(expired.response, 401, "UNAUTHENTICATED");
  fake.failAt = "access.read";
  const outage = await requireMobileBearer(request);
  assert.ok(outage.status === "rejected");
  assert.equal(outage.response.headers.get("www-authenticate"), null);
  await expectFailure(outage.response, 503, "TEMPORARILY_UNAVAILABLE");
});

test("a session token identifies its real owner and revoking another user's device leaves it usable", async () => {
  const first = sessionFixture();
  const second = sessionFixture("device-b");
  const otherUserId = "fixture-other-user";
  fake.state.users.add(otherUserId);
  const row = fake.state.sessions.get("device-b");
  assert.ok(row);
  row.userId = otherUserId;

  assert.equal((await withRefreshToken(logoutRoute, first.refreshToken)).status, 204);
  const request = new Request(`https://app.example.invalid/?userId=${userId}`, {
    headers: { authorization: `Bearer ${second.accessToken}`, "x-user-id": userId },
  });
  const result = await requireMobileBearer(request);
  assert.ok(result.status === "authenticated");
  assert.deepEqual(result.identity, { userId: otherUserId, sessionId: "device-b" });
});
