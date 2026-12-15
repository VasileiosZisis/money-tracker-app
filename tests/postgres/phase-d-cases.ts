import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import { bindWebFixture, mobileContext } from "./bridges";
import type { RunCase } from "./cases";
import { createFixturePool, fixtureIdentitySql, requireFixtureIdentity, withFixture } from "./fixture";
import { ownedPool } from "./owned-pool";
import type { FixtureTarget } from "./target";

type PlanType = "BILL" | "INCOME";
type Template = { id: string; revision: string; lifecycleRevision: string; occurrenceCount: number };
type MonthItem = { id: string; monthRevision: string; status: string; defaultActualDate: string; occurrence: null | {
  origin: "GENERATED" | "LINKED" | null; transaction: null | { id: string; amount: string; source: string; note: string } } };
type Candidate = { id: string; revision: string; sameCategory: boolean; sameAmount: boolean };
type Dashboard = {
  actualIncome: string; actualExpense: string; forecast: { safeToSpend: string; projectedNet: string; pendingPlannedIncome: string };
  realization: { percentage: string };
};

export async function phaseDCases(target: FixtureTarget, run: RunCase) {
  const env = {
    MOBILE_AUTH_API_ENABLED: "true",
    MOBILE_TRANSACTION_CURSOR_SECRET: randomBytes(32).toString("base64url"),
    MOBILE_RATE_LIMIT_KEY_SECRET: randomBytes(32).toString("base64url"),
    VERCEL: "1",
    VERCEL_ENV: "preview",
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    await run("Phase D planning lifecycle, cross-client revisions, exact totals and durable recovery", () =>
      withFixture(target, async (fixture) => {
        const pool = createFixturePool(target, { max: 3 });
        const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
        requireFixtureIdentity(await prisma.$queryRawUnsafe(fixtureIdentitySql), target);
        const own = randomUUID();
        const other = randomUUID();
        const incomplete = randomUUID();
        const day = "2026-12-15";
        const month = "2026-12";
        const prior = "2026-11";
        const mobile = await import("../../lib/api/v1/planning");
        const { financeReconcile } = await import("../../lib/api/v1/finance-records");
        const { dashboardMonthGet, dashboardBalanceGet, serializeDashboardMonth } = await import("../../lib/api/v1/dashboard-reads");
        const { loadDashboardMonthData, webDashboardReader } = await import("../../lib/server/dashboard-reads");
        const { createMobileToken, digestMobileToken } = await import("../../lib/auth/mobile/credentials");
        const webIncome = await import("../../actions/planned-income");
        const webTransactions = await import("../../actions/transactions");
        const fixedNow = new Date("2026-12-14T22:30:00Z");
        type Hook = NonNullable<NonNullable<Parameters<typeof ownedPool>[1]>["query"]>;
        const clock: Hook = async (sql, _pid, forward) => {
          const result = await forward();
          return /^SELECT date_trunc\('milliseconds', clock_timestamp\(\)\) AS "now"$/.test(sql.trim())
            ? { ...result, rows: [{ now: fixedNow }] } : result;
        };
        const owned = await ownedPool(fixture, { query: clock });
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
          function req(path: string, token: string, body?: unknown, key?: string) {
            return new Request("https://fixture.invalid/api/v1/" + path, { method: body === undefined ? "GET" : "POST",
              headers: { authorization: "Bearer " + token, ...(body !== undefined && { "content-type": "application/json" }),
                ...(key && { "idempotency-key": key }) }, body: body === undefined ? undefined : JSON.stringify(body) });
          }
          function get(params: Record<string, string>, token = session.token) {
            return mobileContext.run(owned.execute, () => mobile.plannedGet(req("planned?" + new URLSearchParams(params), token)));
          }
          function save(command: unknown, key: string = randomUUID(), executor = owned, token = session.token) {
            return mobileContext.run(executor.execute, () => mobile.plannedWrite(req("planned", token, command, key)));
          }
          function reconcile(operation: string, key: string) {
            return mobileContext.run(owned.execute, () => financeReconcile(req("finance/reconcile", session.token, { operation }, key)));
          }
          async function data<T>(response: Response, status = 200): Promise<T> {
            assert.equal(response.status, status);
            assert.match(response.headers.get("cache-control") ?? "", /no-store/);
            return (await response.json()).data as T;
          }
          async function template(type: PlanType, id: string) {
            return (await data<{ items: Template[] }>(await get({ view: "templates", type, id }))).items[0];
          }
          async function item(type: PlanType, id: string, selectedMonth = month) {
            return (await data<{ item: MonthItem }>(await get({ type, id, month: selectedMonth }))).item;
          }
          async function candidate(type: PlanType, item: MonthItem, id: string, selectedMonth = month) {
            const result = await data<{ items: Candidate[] }>(await get({
              view: "candidates", type, id: item.id, month: selectedMonth, revision: item.monthRevision,
            }));
            return result.items.find((row) => row.id === id);
          }
          const getDashboard = () => mobileContext.run(owned.execute, () => dashboardMonthGet(req("dashboard/month?month=" + month, session.token)));
          const getBalance = () => mobileContext.run(owned.execute, () => dashboardBalanceGet(req("dashboard/balance", session.token)));
          const addCategory = (userId: string, type: "EXPENSE" | "INCOME", name: string) =>
            prisma.category.create({ data: { userId, type, name } });
          const expense = await addCategory(own, "EXPENSE", "Fictional home");
          const smaller = await addCategory(own, "EXPENSE", "Fictional shops");
          const salary = await addCategory(own, "INCOME", "Fictional payroll");
          const otherCategory = await addCategory(other, "EXPENSE", "Other account");
          const sub = await prisma.subcategory.create({ data: { categoryId: expense.id, name: "Utilities" } });
          const base = { name: "Recurring item", categoryId: expense.id, subcategoryId: sub.id,
            amount: "20.00", day: 1, source: "Recurring source", note: "Recurring note" };
          const add = (input: unknown, type: PlanType = "BILL") => ({ operation: "plan.create", type, input });
          for (const amount of ["0", "-1", "abc", "1000000000000.00", "1.001", 12]) {
            assert.equal((await save(add({ ...base, amount }))).status, 422);
          }
          for (const invalidDay of [0, 29, 1.5, "12"]) {
            assert.equal((await save(add({ ...base, day: invalidDay }))).status, 422);
          }
          assert.equal((await save(add({ ...base, categoryId: otherCategory.id }))).status, 422);
          assert.equal((await save(add({ ...base, categoryId: salary.id }))).status, 422);
          assert.equal((await save(add({ ...base, categoryId: smaller.id }))).status, 422);
          assert.equal((await save(add(base), randomUUID(), owned, unready.token)).status, 403);
          const max = await data<{ id: string }>(await save(add({ ...base, amount: "999999999999.99", day: 28 })), 201);
          const maxPlan = await template("BILL", max.id);
          assert.equal((await save({ operation: "plan.delete", type: "BILL", id: max.id, revision: maxPlan.lifecycleRevision })).status, 200);
          const opening = await prisma.transaction.create({ data: {
            userId: own, type: "INCOME", categoryId: salary.id, localDate: day, amount: "100.00",
          } });
          assert.ok(opening.id);
          const bill = (await data<{ id: string }>(await save(add(base)), 201)).id;
          const income = (await data<{ id: string }>(await save(add({ ...base, categoryId: salary.id, subcategoryId: null,
            name: "Expected income", amount: "50.00", day: 15 }, "INCOME")), 201)).id;
          const billRow = await item("BILL", bill);
          const incomeRow = await item("INCOME", income);
          assert.equal(billRow.status, "overdue");
          assert.equal(incomeRow.status, "due-today");
          assert.equal(billRow.defaultActualDate, day);
          assert.equal((await item("BILL", bill, prior)).status, "passed");
          assert.equal((await item("INCOME", income, "2027-01")).defaultActualDate, "2027-01-15");
          assert.equal((await get({ type: "BILL", id: bill, month }, foreign.token)).status, 404);
          const filtered = await data<{ pendingBills: string; pendingIncome: string; items: MonthItem[] }>(
            await get({ type: "INCOME", showHandled: "false", month }));
          assert.deepEqual([filtered.pendingBills, filtered.pendingIncome, filtered.items.length], ["20.00", "50.00", 1]);
          const before = await data<Dashboard>(await getDashboard());
          assert.deepEqual([before.actualIncome, before.actualExpense, before.forecast.safeToSpend,
            before.forecast.pendingPlannedIncome, before.forecast.projectedNet], ["100.00", "0.00", "80.00", "50.00", "130.00"]);

          const billGenerate = { operation: "plan.generate", type: "BILL", id: bill, revision: billRow.monthRevision,
            month, localDate: day, amount: "25.00", note: "Actual note" };
          assert.equal((await save({ ...billGenerate, localDate: "2026-12-32" })).status, 422);
          const fault = await ownedPool(fixture, { query: (sql, pid, forward) =>
            /^INSERT INTO "MobileWriteReceipt"/.test(sql.trim())
              ? forward("SELECT 1 / 0") : clock(sql, pid, forward) });
          assert.equal((await save(billGenerate, randomUUID(), fault)).status, 503);
          assert.equal((await item("BILL", bill)).occurrence, null);
          const keys = [randomUUID(), randomUUID()];
          const skip = { operation: "plan.skip", type: "BILL", id: bill, month, revision: billRow.monthRevision };
          const race = await Promise.all(keys.map((key) => save(billGenerate, key)));
          assert.deepEqual(race.map((response) => response.status).sort(), [200, 409]);
          const key = keys[race.findIndex((response) => response.status === 200)];
          assert.equal((await save(skip)).status, 409);
          const generatedBill = await item("BILL", bill);
          const actual = generatedBill.occurrence?.transaction;
          assert.ok(actual);
          assert.deepEqual([actual.amount, actual.source, actual.note], ["25.00", "Recurring source", "Actual note"]);
          const billReceipt = await data<{ id: string }>(await save({ ...billGenerate, amount: "25.0" }, key));
          assert.equal((await save({ ...billGenerate, amount: "26.00" }, key)).status, 409);
          const received = await webIncome.markPlannedIncomeReceived({ plannedIncomeId: income, month, localDate: day,
            amount: "65.00", revision: incomeRow.monthRevision });
          assert.ok(received.ok);
          const receivedItem = await item("INCOME", income);
          assert.equal(receivedItem.occurrence?.transaction?.note, "Recurring note");
          const after = await data<Dashboard>(await getDashboard());
          assert.deepEqual([after.actualIncome, after.actualExpense, after.forecast.safeToSpend,
            after.forecast.pendingPlannedIncome, after.forecast.projectedNet, after.realization.percentage],
          ["165.00", "25.00", "140.00", "0.00", "140.00", "130.0"]);
          assert.deepEqual(after, serializeDashboardMonth(await loadDashboardMonthData(webDashboardReader, month, own, day, "EUR", false), month, day));

          const webRecord = (await webTransactions.listTransactions({ month })).find(({ id }) => id === actual.id);
          assert.ok(webRecord);
          assert.ok((await webTransactions.updateTransaction(actual.id, {
            amount: "26.25", type: "EXPENSE", categoryId: expense.id, subcategoryId: sub.id, localDate: day,
          }, webRecord.revision)).ok);
          const undo = { operation: "plan.undo", type: "BILL", id: bill, month, revision: generatedBill.monthRevision };
          assert.equal((await save(undo)).status, 409);
          const current = await item("BILL", bill);
          assert.equal((await save({ ...undo, revision: current.monthRevision })).status, 200);
          assert.equal(await prisma.transaction.count({ where: { userId: own, id: actual.id } }), 0);
          assert.deepEqual(await data(await reconcile("plan.generate", key)), { status: "recorded", id: billReceipt.id });
          assert.deepEqual(await data(await save(billGenerate, key)), billReceipt);
          const closed = randomUUID();
          assert.deepEqual(await data(await reconcile("plan.skip", closed)), { status: "closed" });
          const unhandled = await item("BILL", bill);
          assert.equal((await save({ ...skip, revision: unhandled.monthRevision }, closed)).status, 409);

          const beforeOccurrence = await template("BILL", bill);
          const completedBefore = await data<{ summary: { endingBalance: string } | null }>(await getBalance());
          const plannedHistory = await item("BILL", bill, prior);
          assert.equal((await save({ ...billGenerate, revision: plannedHistory.monthRevision, month: prior, localDate: prior + "-10",
            amount: "20.00" })).status, 200);
          const historical = await item("BILL", bill, prior);
          const pendingDelete = await template("BILL", bill);
          const deactivation = { operation: "plan.lifecycle", type: "BILL", id: bill, revision: pendingDelete.lifecycleRevision, active: false };
          assert.equal((await save({ ...deactivation, revision: beforeOccurrence.lifecycleRevision })).status, 409);
          assert.equal((await save({ operation: "plan.delete", type: "BILL", id: bill, revision: beforeOccurrence.lifecycleRevision })).status, 409);
          assert.equal((await save(deactivation)).status, 200);
          assert.equal((await item("BILL", bill, prior)).status, "paid");
          assert.equal((await get({ type: "BILL", id: bill, month })).status, 404);
          assert.equal(completedBefore.summary, null);
          assert.equal((await data<{ summary: { endingBalance: string } }>(await getBalance())).summary.endingBalance, "-20.00");
          const inactive = await template("BILL", bill);
          assert.equal((await save({ ...deactivation, active: true, revision: inactive.lifecycleRevision })).status, 200);
          const existing = await prisma.transaction.create({ data: { userId: own, type: "EXPENSE", categoryId: smaller.id,
            localDate: day, amount: "14.00" } });
          const currentBill = await item("BILL", bill);
          const selected = await candidate("BILL", currentBill, existing.id);
          assert.ok(selected && !selected.sameAmount && !selected.sameCategory);
          const link = { operation: "plan.link", type: "BILL", id: bill, month, revision: currentBill.monthRevision,
            transactionId: existing.id, candidateRevision: selected.revision };
          const beforeLink = await data<Dashboard>(await getDashboard());
          assert.equal((await save(link)).status, 200);
          assert.equal((await data<Dashboard>(await getDashboard())).actualExpense, beforeLink.actualExpense);
          assert.equal((await save({ operation: "plan.delete", type: "BILL", id: bill, revision: pendingDelete.lifecycleRevision })).status, 409);
          const deletion = await template("BILL", bill);
          assert.equal(deletion.occurrenceCount, 2);
          assert.equal((await save({ operation: "plan.delete", type: "BILL", id: bill, revision: deletion.lifecycleRevision })).status, 200);
          assert.equal(await prisma.plannedBillOccurrence.count({ where: { userId: own, plannedBillId: bill } }), 0);
          assert.equal(await prisma.transaction.count({ where: { userId: own, id: { in: [existing.id, historical.occurrence!.transaction!.id] } } }), 2);

          const incomeTemplate = await template("INCOME", income);
          const incomeUpdate = { operation: "plan.update", type: "INCOME", id: income, revision: incomeTemplate.revision,
            input: { ...base, name: "Native update", categoryId: salary.id, subcategoryId: null, amount: "50.00" } };
          const [nativeEdit, webEdit] = await Promise.all([save(incomeUpdate), webIncome.updatePlannedIncome({
            id: income, revision: incomeTemplate.revision, name: "Web update", categoryId: salary.id,
            amount: "50.00", expectedDayOfMonth: 28, isActive: true,
          })]);
          assert.equal(Number(nativeEdit.status === 200) + Number(webEdit.ok), 1);
          const updatedIncome = await item("INCOME", income);
          assert.equal(updatedIncome.occurrence?.transaction?.amount, "65.00");
          const incomeActual = updatedIncome.occurrence?.transaction;
          assert.ok(incomeActual);
          const webIncomeRecord = (await webTransactions.listTransactions({ month })).find(({ id }) => id === incomeActual.id);
          assert.ok(webIncomeRecord);
          assert.ok((await webTransactions.updateTransaction(incomeActual.id, {
            amount: "66.00", type: "INCOME", categoryId: salary.id, localDate: day,
          }, webIncomeRecord.revision)).ok);
          assert.equal((await save({ ...undo, type: "INCOME", id: income, revision: updatedIncome.monthRevision })).status, 409);
          const refreshedIncome = await item("INCOME", income);
          assert.equal((await save({ ...undo, type: "INCOME", id: income, revision: refreshedIncome.monthRevision })).status, 200);
          assert.equal(await prisma.transaction.count({ where: { userId: own, id: incomeActual.id } }), 0);
          const incomePending = await item("INCOME", income);
          const incomeCandidate = await candidate("INCOME", incomePending, opening.id);
          assert.ok(incomeCandidate);
          const incomeSkip = { ...skip, type: "INCOME", id: income, revision: incomePending.monthRevision };
          assert.equal((await save(incomeSkip)).status, 200);
          const skipped = await item("INCOME", income);
          assert.equal(skipped.status, "skipped");
          assert.equal((await save({ ...link, type: "INCOME", id: income, revision: skipped.monthRevision,
            transactionId: opening.id, candidateRevision: incomeCandidate.revision })).status, 200);
          const linked = await item("INCOME", income);
          assert.equal(linked.occurrence?.origin, "LINKED");
          assert.equal((await save({ ...undo, type: "INCOME", id: income, revision: linked.monthRevision })).status, 200);
          assert.ok(await prisma.transaction.findUnique({ where: { id: opening.id } }));
          const foreignActual = await prisma.transaction.create({ data: {
            userId: other, type: "INCOME", categoryId: (await addCategory(other, "INCOME", "Foreign income")).id,
            localDate: day, amount: "12.34",
          } });
          const unlinked = await item("INCOME", income);
          const foreignLink = { ...link, type: "INCOME", id: income, revision: unlinked.monthRevision,
            transactionId: foreignActual.id, candidateRevision: incomeCandidate.revision };
          assert.equal((await save(foreignLink)).status, 409);
          const foreignReceipt = mobileContext.run(owned.execute, () =>
            financeReconcile(req("finance/reconcile", foreign.token, { operation: "plan.generate" }, key)));
          assert.deepEqual(await data(await foreignReceipt), { status: "closed" });
          assert.deepEqual(await data(await reconcile("plan.generate", key)), { status: "recorded", id: billReceipt.id });

          const competing = (await data<{ id: string }>(await save(add({ ...base,
            categoryId: salary.id, subcategoryId: null, name: "Second income plan",
          }, "INCOME")), 201)).id;
          const competitor = await item("INCOME", competing);
          const secondCandidate = await candidate("INCOME", competitor, opening.id);
          assert.ok(secondCandidate);
          const links = await Promise.all([
            save({ ...foreignLink, transactionId: opening.id, candidateRevision: incomeCandidate.revision }),
            save({ ...foreignLink, id: competing, revision: competitor.monthRevision,
              transactionId: opening.id, candidateRevision: secondCandidate.revision }),
          ]);
          assert.deepEqual(links.map((response) => response.status).sort(), [200, 409]);
          assert.equal(await prisma.plannedIncomeOccurrence.count({ where: { userId: own, transactionId: opening.id } }), 1);

          const future = "2027-01";
          const futureItem = await item("INCOME", competing, future);
          const planRace = await Promise.all([
            save({ ...incomeSkip, id: competing, month: future, revision: futureItem.monthRevision }),
            save({ ...billGenerate, type: "INCOME", id: competing, month: future, localDate: future + "-01",
              revision: futureItem.monthRevision }),
          ]);
          assert.deepEqual(planRace.map((response) => response.status).sort(), [200, 409]);
          const futureHandled = await item("INCOME", competing, future);
          assert.equal((await save({ ...undo, type: "INCOME", id: competing, month: future,
            revision: futureHandled.monthRevision })).status, 200);
          assert.equal((await item("INCOME", competing, future)).status, "upcoming");

          const January = Array.from({ length: 51 }, (_, index) => ({
            userId: own, type: "INCOME" as const, localDate: future + "-12", amount: "1.00",
            categoryId: salary.id, source: "Fictional continuation " + index,
          }));
          await prisma.transaction.createMany({ data: January });
          const futureRevision = (await item("INCOME", competing, future)).monthRevision;
          const candidateScope = { view: "candidates", type: "INCOME", id: competing, month: future, revision: futureRevision };
          const firstPage = await data<{ items: Candidate[]; nextCursor: string }>(await get(candidateScope));
          assert.equal(firstPage.items.length, 50);
          assert.ok(firstPage.nextCursor);
          const first = firstPage.items[0];
          const firstActual = (await webTransactions.listTransactions({ month: future })).find(({ id }) => id === first.id);
          assert.ok(firstActual);
          assert.ok((await webTransactions.deleteTransaction(first.id, firstActual.deletionRevision)).ok);
          const tail = await data<{ items: Candidate[]; nextCursor: null }>(await get({ ...candidateScope, cursor: firstPage.nextCursor }));
          assert.equal(tail.items.length, 1);
          assert.ok(!firstPage.items.some(({ id }) => id === tail.items[0].id));
          assert.equal((await get({ ...candidateScope, cursor: firstPage.nextCursor, month: "2027-02",
            revision: (await item("INCOME", competing, "2027-02")).monthRevision })).status, 400);

          await prisma.plannedIncome.createMany({ data: Array.from({ length: 51 }, (_, index) => ({
            userId: own, categoryId: salary.id, name: "Fictional template " + index, amount: "1.00", expectedDayOfMonth: 1,
          })) });
          const plansScope = { type: "INCOME", month: future, showHandled: "false" };
          const managesScope = { view: "templates", type: "INCOME", active: "true" };
          type Page = { items: { id: string }[]; nextPage: number; snapshotRevision: string };
          const plansPage = await data<Page>(await get(plansScope));
          const managesPage = await data<Page>(await get(managesScope));
          assert.equal(plansPage.nextPage, 1);
          assert.equal(managesPage.nextPage, 1);
          assert.equal((await get({ ...plansScope, page: "1", snapshot: plansPage.snapshotRevision })).status, 200);
          assert.equal((await get({ ...managesScope, page: "1", snapshot: managesPage.snapshotRevision })).status, 200);
          const changedPlan = await template("INCOME", plansPage.items[0].id);
          assert.equal((await save({ operation: "plan.lifecycle", type: "INCOME", id: changedPlan.id,
            revision: changedPlan.lifecycleRevision, active: false })).status, 200);
          assert.equal((await get({ ...plansScope, page: "1", snapshot: plansPage.snapshotRevision })).status, 409);
          assert.equal((await get({ ...managesScope, page: "1", snapshot: managesPage.snapshotRevision })).status, 409);

          await prisma.mobileSession.update({ where: { id: session.sessionId }, data: { revokedAt: new Date() } });
          assert.equal((await save(add(base))).status, 401);
        } finally {
          await prisma.user.deleteMany({ where: { id: { in: [own, other, incomplete] } } });
          await prisma.$disconnect();
          await pool.end();
        }
      }), 90_000);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
