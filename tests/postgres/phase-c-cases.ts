import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import { bindWebFixture, mobileContext } from "./bridges";
import type { RunCase } from "./cases";
import { createFixturePool, fixtureIdentitySql, requireFixtureIdentity, withFixture } from "./fixture";
import { ownedPool } from "./owned-pool";
import type { FixtureTarget } from "./target";

type MoneyRow = { name: string; amount: string; drillable?: boolean; subcategories?: MoneyRow[] };
type Month = {
  localDate: string; month: string; monthRelation: string; actualIncome: string; actualExpense: string; netLeft: string;
  cashflow: { day: number; income: string; expense: string | null }[];
  spending: MoneyRow[];
  forecast: { incomeSoFar: string; expenseSoFar: string; remainingSpend: string; safeToSpend: string;
    dailySafeSpend: string; weeklySafeSpend: string; projectedNet: string; confidence: string; source: string };
  realization: { percentage: string | null; status: string };
  pace: { direction: string; recordedExpenses: string };
  attention: { type: string }[];
  plannedBills: { state: string; items: { status: string }[] };
  plannedIncome: { state: string; items: { status: string }[] };
};
type Balance = {
  period: { startMonth: string; endMonth: string } | null; emptyReason: string | null;
  validationError: string | null; hasActivityInPeriod: boolean;
  summary: { startingBalance: string; netChange: string; endingBalance: string; points: { month: string; amount: string }[] } | null;
};
type Adjustments = { items: { id: string; amount: string; effectiveMonth: string; note: string; revision: string }[] };

export async function phaseCCases(target: FixtureTarget, run: RunCase) {
  const env = {
    MOBILE_AUTH_API_ENABLED: "true",
    MOBILE_RATE_LIMIT_KEY_SECRET: randomBytes(32).toString("base64url"),
    MOBILE_TRANSACTION_CURSOR_SECRET: randomBytes(32).toString("base64url"),
    VERCEL: "1",
    VERCEL_ENV: "preview",
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    await run("Phase C coherent Dashboard API and canonical web results, periods, exact amounts and adjustment recovery", () =>
      withFixture(target, async (fixture) => {
        const pool = createFixturePool(target, { max: 2 });
        const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
        requireFixtureIdentity(await prisma.$queryRawUnsafe(fixtureIdentitySql), target);
        const own = randomUUID();
        const other = randomUUID();
        const incomplete = randomUUID();
        const ids = [own, other, incomplete];
        const { createMobileToken, digestMobileToken } = await import("../../lib/auth/mobile/credentials");
        const dashboard = await import("../../lib/api/v1/dashboard-reads");
        const transactions = await import("../../lib/api/v1/financial-reads");
        const adjustments = await import("../../lib/api/v1/balance-adjustments");
        const { financeReconcile } = await import("../../lib/api/v1/finance-records");
        const { loadDashboardMonthData, loadDashboardTotalBalanceData, webDashboardReader } = await import("../../lib/server/dashboard-reads");
        const { financeMutationStatements } = await import("../../lib/server/finance-mutation-statements");
        const webAdjustment = await import("../../actions/balance-adjustments");
        const date = "2026-12-22";
        const month = "2026-12";
        let fixtureNow = new Date(date + "T12:00:00Z");
        type QueryHook = NonNullable<NonNullable<Parameters<typeof ownedPool>[1]>["query"]>;
        const fixedClock: QueryHook = async (sql, _pid, forward) => {
          const result = await forward();
          if (/^SELECT date_trunc\('milliseconds', clock_timestamp\(\)\) AS "now"$/.test(sql.trim()) ||
            sql.trim() === financeMutationStatements.readBalanceAdjustmentClock[1].trim()) {
            const rows = result.rows.map((row) => {
              assert.ok(row && typeof row === "object");
              return { ...row, now: fixtureNow };
            });
            return { ...result, rows };
          }
          return result;
        };
        const owned = await ownedPool(fixture, { query: fixedClock });
        async function account(id: string, setup = true) {
          await prisma.user.create({ data: { id, currency: "EUR", timeZone: "Europe/Chisinau", hasCompletedSetup: setup } });
          const token = createMobileToken("access");
          const sessionId = randomUUID();
          await fixture.observer.query(`INSERT INTO "MobileSession"
            ("id", "userId", "createdAt", "absoluteExpiresAt", "accessTokenDigest", "accessExpiresAt")
            VALUES ($1, $2, now(), now() + interval '1 day', $3, now() + interval '40 minutes')`,
          [sessionId, id, digestMobileToken("access", token)]);
          return { token, sessionId };
        }
        try {
          const session = await account(own);
          const foreign = await account(other);
          const unready = await account(incomplete, false);
          bindWebFixture(prisma, own);
          const req = (path: string, token = session.token, method = "GET", input?: unknown, key?: string) =>
            new Request("https://fixture.invalid/api/v1/" + path, { method,
              headers: { authorization: `Bearer ${token}`, ...(input !== undefined && { "content-type": "application/json" }),
                ...(key && { "idempotency-key": key }) }, body: input === undefined ? undefined : JSON.stringify(input) });
          const call = (work: () => Promise<Response>, executor = owned) => mobileContext.run(executor.execute, work);
          async function payload<T>(response: Response, status = 200): Promise<T> {
            assert.equal(response.status, status);
            assert.match(response.headers.get("cache-control") ?? "", /no-store/);
            return (await response.json()).data as T;
          }
          const monthGet = (query = "", token?: string) => call(() => dashboard.dashboardMonthGet(req("dashboard/month" + query, token)));
          const balanceGet = (query = "", token?: string) => call(() => dashboard.dashboardBalanceGet(req("dashboard/balance" + query, token)));
          const list = (token?: string) => call(() => adjustments.adjustmentsGet(req("balance-adjustments", token)));
          const save = (input: unknown, key = randomUUID(), executor = owned) => call(() =>
            adjustments.adjustmentCreate(req("balance-adjustments", session.token, "POST", input, key)), executor);
          const params = (id: string) => ({ params: Promise.resolve({ id }) });
          const patch = (id: string, revision: string, input: unknown, key = randomUUID(), token = session.token) => call(() =>
            adjustments.adjustmentUpdate(req("balance-adjustments/" + id, token, "PATCH", { revision, adjustment: input }, key), params(id)));
          const remove = (id: string, revision: string, key = randomUUID(), token = session.token) => call(() =>
            adjustments.adjustmentDelete(req("balance-adjustments/" + id, token, "DELETE", { revision }, key), params(id)));
          const reconcile = (key: string, operation: string) => call(() =>
            financeReconcile(req("finance/reconcile", session.token, "POST", { operation }, key)));

          assert.equal((await monthGet("", unready.token)).status, 403);
          assert.equal((await monthGet("?userId=" + own)).status, 400);
          assert.equal((await monthGet("?month=2026-12&month=2027-01")).status, 400);
          assert.equal((await monthGet("?month=2026-13")).status, 422);
          assert.equal((await balanceGet("", foreign.token)).status, 200);
          assert.equal((await payload<Balance>(await balanceGet("", foreign.token))).emptyReason, "NO_COMPLETED_HISTORY");
          const empty = await payload<Month>(await monthGet("", foreign.token));
          assert.equal(empty.forecast.source, "none");
          assert.equal(empty.realization.status, "unavailable");
          assert.equal(empty.plannedBills.state, "no-active-plans");

          const [variable, billCategory, income, foreignCategory] = await Promise.all([
            prisma.category.create({ data: { userId: own, type: "EXPENSE", name: "Fictional groceries", isArchived: true } }),
            prisma.category.create({ data: { userId: own, type: "EXPENSE", name: "Fictional housing" } }),
            prisma.category.create({ data: { userId: own, type: "INCOME", name: "Fictional payroll" } }),
            prisma.category.create({ data: { userId: other, type: "EXPENSE", name: "Foreign classification" } }),
          ]);
          const realTag = await prisma.subcategory.create({ data: { categoryId: variable.id, name: "Local market" } });
          const foreignTag = await prisma.subcategory.create({ data: { categoryId: foreignCategory.id, name: "Foreign tag" } });
          const add = (localDate: string, amount: string, type: "INCOME" | "EXPENSE", categoryId: string, subcategoryId?: string) =>
            prisma.transaction.create({ data: { userId: own, localDate, amount, type, categoryId, subcategoryId } });
          await add("2020-03-10", "50.00", "EXPENSE", variable.id);
          await add("2023-02-02", "100.00", "INCOME", income.id);
          await add("2026-11-02", "1333.33", "EXPENSE", variable.id);
          await add("2026-11-04", "2000.00", "EXPENSE", billCategory.id);
          const received = await add("2026-12-05", "2500.00", "INCOME", income.id);
          await add("2026-12-14", "500.00", "INCOME", income.id);
          await add("2026-12-18", "660.00", "EXPENSE", variable.id, realTag.id);
          await add("2026-12-18", "900.00", "EXPENSE", variable.id);
          await add("2026-12-18", "40.00", "EXPENSE", variable.id, foreignTag.id);
          await add("2026-12-03", "200.00", "EXPENSE", billCategory.id);
          await prisma.plannedBill.create({ data: { userId: own, name: "Fictional rent", amount: "500.00", dueDayOfMonth: 21, categoryId: billCategory.id } });
          await prisma.plannedIncome.create({ data: { userId: own, name: "Fictional grant", amount: "250.00", expectedDayOfMonth: 25, categoryId: income.id } });
          const payroll = await prisma.plannedIncome.create({ data: { userId: own, name: "Fictional salary", amount: "1000.00", expectedDayOfMonth: 5, categoryId: income.id } });
          await prisma.plannedIncomeOccurrence.create({ data: { userId: own, plannedIncomeId: payroll.id,
            month, status: "RECEIVED", transactionId: received.id, paymentSource: "LINKED", receivedAtLocalDate: received.localDate } });
          const scenario = await payload<Month>(await monthGet());
          assert.deepEqual([scenario.localDate, scenario.month, scenario.monthRelation], [date, month, "current"]);
          assert.deepEqual([scenario.actualIncome, scenario.actualExpense, scenario.netLeft], ["3000.00", "1800.00", "1200.00"]);
          assert.deepEqual([scenario.forecast.remainingSpend, scenario.forecast.safeToSpend, scenario.forecast.dailySafeSpend,
            scenario.forecast.weeklySafeSpend, scenario.forecast.projectedNet], ["900.00", "300.00", "30.00", "210.00", "550.00"]);
          assert.equal(scenario.realization.percentage, "200.0");
          assert.equal(scenario.pace.recordedExpenses, "1600.00");
          assert.equal(scenario.plannedBills.items[0].status, "overdue");
          assert.equal(scenario.plannedIncome.items[0].status, "upcoming");
          assert.ok(scenario.attention.some(({ type }) => type === "ABOVE_USUAL_SPENDING_PACE"));
          assert.ok(scenario.attention.length <= 6);
          assert.deepEqual(scenario.spending[0].subcategories?.map(({ name, amount, drillable }) => [name, amount, drillable]), [
            ["No subcategory", "900.00", true], ["Local market", "660.00", true], ["Unavailable subcategory", "40.00", false],
          ]);
          assert.doesNotMatch(JSON.stringify(scenario), /Foreign (?:tag|classification)/);
          const nullRows = await payload<{ items: { amount: string }[] }>(await call(() =>
            transactions.transactionsGet(req(`transactions?month=${month}&categoryId=${variable.id}&withoutSubcategory=true`))));
          assert.deepEqual(nullRows.items.map(({ amount }) => amount), ["900.00"]);
          const verifyMonth = await loadDashboardMonthData(webDashboardReader, month, own, date, "EUR", true);
          assert.equal(verifyMonth.forecast.safeToSpend.toFixed(2), scenario.forecast.safeToSpend);
          assert.equal(verifyMonth.chartSeries[21].exactExpense, scenario.cashflow[21].expense);
          assert.equal(verifyMonth.plannedIncomeRealization.percentage?.toFixed(1), scenario.realization.percentage);
          assert.ok(verifyMonth.plannedBills[0].linkCandidates.length > 0);

          const original = await payload<Balance>(await balanceGet());
          assert.equal(original.period?.startMonth, "2020-03");
          assert.equal(original.summary?.endingBalance, "-3283.33");
          assert.equal(original.summary?.points.find((point) => point.month === "2020-04")?.amount, "-50.00");
          assert.equal(original.summary?.points.find((point) => point.month === "2023-02")?.amount, "50.00");
          const expectedRanges = [
            ["current-year", "2026-01"], ["last-3-months", "2026-09"], ["last-6-months", "2026-06"],
            ["last-9-months", "2026-03"], ["last-12-months", "2025-12"], ["previous-1-year", "2025-01"],
            ["previous-2-years", "2024-01"], ["previous-3-years", "2023-01"],
            ["custom&balanceMode=months&balanceStart=2026-11&balanceEnd=2026-11", "2026-11"],
            ["custom&balanceMode=years&balanceStart=2021&balanceEnd=2022", "2021-01"],
          ];
          for (const [query, start] of expectedRanges) {
            const result = await payload<Balance>(await balanceGet("?balanceRange=" + query));
            assert.equal(result.period?.startMonth, start);
            assert.equal(result.summary?.points.at(-1)?.amount, result.summary?.endingBalance);
          }
          const beforeActivity = await payload<Balance>(await balanceGet("?balanceRange=custom&balanceStart=2018-01&balanceEnd=2019-12"));
          assert.equal(beforeActivity.hasActivityInPeriod, false);
          const carried = await payload<Balance>(await balanceGet("?balanceRange=custom&balanceStart=2021-01&balanceEnd=2021-01"));
          assert.equal(carried.hasActivityInPeriod, false);
          assert.deepEqual([carried.summary?.startingBalance, carried.summary?.endingBalance], ["-50.00", "-50.00"]);
          for (const invalid of ["custom&balanceStart=2025-10&balanceEnd=2025-01",
            "custom&balanceStart=2026-01&balanceEnd=2026-12", "custom&balanceMode=years&balanceStart=2025&balanceEnd=2026"]) {
            const result = await payload<Balance>(await balanceGet("?balanceRange=" + invalid));
            assert.ok(result.validationError);
            assert.deepEqual(result.period, original.period);
          }
          const webLedger = await loadDashboardTotalBalanceData(webDashboardReader, { userId: own, referenceDate: date, searchParams: {} });
          assert.equal(webLedger.summary?.endingBalance.toFixed(2), original.summary?.endingBalance);
          fixtureNow = new Date("2027-01-01T00:30:00Z");
          assert.equal((await payload<Balance>(await balanceGet("?balanceRange=current-year"))).emptyReason, "NO_COMPLETED_PERIOD");
          await prisma.user.update({ where: { id: own }, data: { timeZone: "America/New_York" } });
          assert.equal((await payload<Month>(await monthGet())).localDate, "2026-12-31");
          await prisma.user.update({ where: { id: own }, data: { timeZone: "Europe/Chisinau" } });
          assert.equal((await payload<Month>(await monthGet())).localDate, "2027-01-01");
          fixtureNow = new Date(date + "T12:00:00Z");

          const input = { amount: "150.00", effectiveMonth: "2026-11", note: "Fictional opening balance" };
          for (const invalid of [{ amount: "0" }, { amount: "-1" }, { amount: "1.001" }, { effectiveMonth: "2026-12" },
            { effectiveMonth: "2027-01" }, { effectiveMonth: "0000-11" }, { note: "v".repeat(501) }]) {
            assert.equal((await save({ ...input, ...invalid })).status, 422);
          }
          const key = randomUUID();
          const created = await payload<{ id: string }>(await save(input, key), 201);
          assert.equal((await payload<Balance>(await balanceGet())).summary?.endingBalance, "-3133.33");
          assert.deepEqual(await payload<Month>(await monthGet()), scenario);
          const [record] = (await payload<Adjustments>(await list())).items;
          assert.equal(record.revision, (await webAdjustment.listBalanceAdjustments())[0].revision);
          assert.deepEqual((await payload<Adjustments>(await list(foreign.token))).items, []);
          assert.equal((await patch(created.id, record.revision, input, randomUUID(), foreign.token)).status, 404);
          assert.equal((await remove(created.id, record.revision, randomUUID(), foreign.token)).status, 404);
          const moved = { ...input, amount: "999999999999.99", effectiveMonth: "2025-06" };
          const winning = await Promise.all([patch(created.id, record.revision, moved),
            webAdjustment.updateBalanceAdjustment({ ...moved, id: created.id, revision: record.revision })]);
          assert.equal(Number(winning[0].status === 200) + Number(winning[1].ok), 1);
          assert.equal((await patch(created.id, record.revision, input)).status, 409);
          const [updated] = (await payload<Adjustments>(await list())).items;
          const deleteKey = randomUUID();
          assert.deepEqual(await payload(await remove(updated.id, updated.revision, deleteKey)), created);
          assert.deepEqual(await payload(await save(input, key), 201), created);
          assert.deepEqual(await payload(await reconcile(deleteKey, "adjustment.delete")), { status: "recorded", id: created.id });
          assert.equal((await save({ ...input, note: "Conflicting replay" }, key)).status, 409);
          assert.equal((await payload<Adjustments>(await list())).items.length, 0);
          assert.ok((await webAdjustment.createBalanceAdjustment({ ...input, amount: "0.01" })).ok);
          const [webCreated] = await webAdjustment.listBalanceAdjustments();
          assert.ok((await webAdjustment.deleteBalanceAdjustment(webCreated)).ok);

          let receiptTouched = false;
          const lost = await ownedPool(fixture, { async query(sql, _pid, forward) {
            if (sql.startsWith("BEGIN ")) receiptTouched = false;
            if (/INSERT INTO "MobileWriteReceipt"/.test(sql)) receiptTouched = true;
            if (receiptTouched && sql === "COMMIT") { await forward(); throw new Error("Suppressed commit acknowledgement"); }
            return forward();
          } });
          const rollback = await ownedPool(fixture, { async query(sql, _pid, forward) {
            if (/INSERT INTO "MobileWriteReceipt"/.test(sql)) throw new Error("Pre-commit rollback");
            return forward();
          } });
          const rolledBack = randomUUID();
          assert.equal((await save(input, rolledBack, rollback)).status, 503);
          assert.deepEqual(await payload(await reconcile(rolledBack, "adjustment.create")), { status: "closed" });
          assert.equal((await save(input, rolledBack)).status, 409);
          const committed = randomUUID();
          assert.equal((await save(input, committed, lost)).status, 503);
          const recovered = await payload<{ id: string; status: string }>(await reconcile(committed, "adjustment.create"));
          assert.equal(recovered.status, "recorded");
          assert.deepEqual(await payload(await save(input, committed), 201), { id: recovered.id });
          assert.deepEqual((await payload<Adjustments>(await list())).items.map(({ id }) => id), [recovered.id]);
          assert.deepEqual(await payload<Month>(await monthGet()), scenario);

          await add("2026-12-27", "51.25", "EXPENSE", variable.id);
          await add("2026-12-28", "51.00", "INCOME", income.id);
          const dated = await payload<Month>(await monthGet());
          assert.deepEqual([dated.actualIncome, dated.actualExpense, dated.forecast.incomeSoFar, dated.forecast.expenseSoFar],
            ["3051.00", "1851.25", "3000.00", "1800.00"]);
          assert.deepEqual(dated.cashflow.slice(-1), [{ day: 31, income: "3051.00", expense: null }]);
          await add("2027-01-01", "30.00", "INCOME", income.id);
          const future = await payload<Month>(await monthGet("?month=2027-01"));
          assert.equal(future.cashflow[0].income, "0.00");
          assert.equal(future.actualIncome, "30.00");
          assert.equal(future.realization.status, "not-started");
          assert.ok(future.forecast.safeToSpend.startsWith("-"));
          const past = await payload<Month>(await monthGet("?month=2024-02"));
          assert.equal(past.cashflow.length, 29);
          assert.equal(past.plannedBills.items[0].status, "passed");
          assert.equal(past.forecast.weeklySafeSpend, "0.00");
          assert.equal((await payload<Month>(await monthGet("?month=1000-01"))).cashflow.length, 31);

          await prisma.transaction.createMany({ data: Array.from({ length: 100 }, () => ({
            userId: own, localDate: "2021-05-01", amount: "999999999999.99", type: "INCOME", categoryId: income.id,
          })) });
          await add("2021-05-02", "1.01", "INCOME", income.id);
          const aggregate = await payload<Month>(await monthGet("?month=2021-05"));
          assert.equal(aggregate.actualIncome, "100000000000000.01");
          assert.equal(aggregate.cashflow.at(-1)?.income, "100000000000000.01");
          await fixture.observer.query('UPDATE "MobileSession" SET "revokedAt" = clock_timestamp() WHERE "id" = $1', [session.sessionId]);
          assert.equal((await monthGet()).status, 401);
          await fixture.clean(new Set([...owned.pids, ...lost.pids, ...rollback.pids]));
        } finally {
          await prisma.transaction.deleteMany({ where: { userId: { in: ids } } });
          await prisma.user.deleteMany({ where: { id: { in: ids } } });
          await prisma.$disconnect();
          await pool.end();
          // The guarded preflight starts this dedicated suite with an empty limiter.
          await fixture.observer.query(`DELETE FROM "MobileRateLimitBucket" WHERE "policy" = 'financial_write_account'`);
          await fixture.observer.query(`UPDATE "MobileRateLimitCapacity"
            SET "bucketCount" = (SELECT count(*) FROM "MobileRateLimitBucket") WHERE "id" = 1`);
        }
      }), 60_000);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
