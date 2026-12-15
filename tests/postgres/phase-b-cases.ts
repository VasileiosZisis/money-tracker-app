import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import { bindWebFixture, mobileContext } from "./bridges";
import type { RunCase } from "./cases";
import { createFixturePool, fixtureIdentitySql, requireFixtureIdentity, withFixture, type Fixture } from "./fixture";
import { ownedPool } from "./owned-pool";
import type { FixtureTarget } from "./target";

async function seedSession(fixture: Fixture, userId: string, setup = true) {
  const { createMobileToken, digestMobileToken } = await import("../../lib/auth/mobile/credentials");
  const token = createMobileToken("access");
  const sessionId = randomUUID();
  await fixture.observer.query(`
    INSERT INTO "User" ("id", "name", "currency", "timeZone", "hasCompletedSetup", "updatedAt")
    VALUES ($1, 'Fictional Phase B', 'USD', 'Europe/Chisinau', $2, now())
  `, [userId, setup]);
  await fixture.observer.query(`
    INSERT INTO "MobileSession" ("id", "userId", "createdAt", "absoluteExpiresAt", "accessTokenDigest", "accessExpiresAt")
    VALUES ($1, $2, now() - interval '1 minute', now() + interval '1 day', $3, now() + interval '15 minutes')
  `, [sessionId, userId, digestMobileToken("access", token)]);
  return { token, sessionId };
}

export async function phaseBCases(target: FixtureTarget, run: RunCase) {
  const env = {
    MOBILE_AUTH_API_ENABLED: "true",
    MOBILE_RATE_LIMIT_KEY_SECRET: randomBytes(32).toString("base64url"),
    MOBILE_TRANSACTION_CURSOR_SECRET: randomBytes(32).toString("base64url"),
    VERCEL: "1",
    VERCEL_ENV: "preview",
    TZ: "Europe/Chisinau",
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    await run("Phase B cross-client finance on the same isolated PostgreSQL records", () => withFixture(target, async (fixture) => {
      const pool = createFixturePool(target, { max: 1 });
      const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
      const user = randomUUID();
      const other = randomUUID();
      const incomplete = randomUUID();
      const ids = [user, other, incomplete];
      requireFixtureIdentity(await prisma.$queryRawUnsafe(fixtureIdentitySql), target);
      await pool.query("SET TIME ZONE 'Europe/Chisinau'");
      const own = await seedSession(fixture, user);
      const foreign = await seedSession(fixture, other);
      const unready = await seedSession(fixture, incomplete, false);
      bindWebFixture(prisma, user);
      const owned = await ownedPool(fixture);
      const api = await import("../../lib/api/v1/finance-records");
      const reads = await import("../../lib/api/v1/financial-reads");
      const create = await import("../../lib/api/v1/transaction-create");
      const transactions = await import("../../actions/transactions");
      const categories = await import("../../actions/categories");
      const planned = await import("../../actions/planned-bills");
      const plannedIncome = await import("../../actions/planned-income");
      const { readMonthlyActuals } = await import("../../lib/server/financial-reads");
      const localDate = "2026-03-31";
      const month = localDate.slice(0, 7);
      const request = (path: string, method: string, body?: unknown, key?: string, token = own.token) =>
        new Request("https://fixture.invalid/api/v1/" + path, {
          method, headers: { authorization: `Bearer ${token}`, ...(body !== undefined && { "content-type": "application/json" }),
            ...(key && { "idempotency-key": key }) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      const params = (id: string) => ({ params: Promise.resolve({ id }) });
      const call = (work: () => Promise<Response>, executor = owned) => mobileContext.run(executor.execute, work);
      async function data<T>(response: Response, status: number): Promise<T> {
        assert.equal(response.status, status);
        const result = await response.json();
        return result.data;
      }
      const nativeCategory = (name: string, type: "INCOME" | "EXPENSE", subcategoryNames: string[] = []) =>
        call(() => api.categoryCreate(request("categories", "POST", { name, type, subcategoryNames }, randomUUID())));
      const expensePayload = { type: "EXPENSE" as const, amount: "999999999999.99", categoryId: "", localDate,
        subcategoryId: null, source: "Fictional vendor", note: "Fictional note" };
      try {
        assert.equal((await call(() => api.categoryCreate(request("categories", "POST", {
          name: "Blocked", type: "EXPENSE",
        }, randomUUID(), unready.token)))).status, 403);
        bindWebFixture(prisma, incomplete);
        assert.equal((await categories.createCategory({ name: "Blocked", type: "EXPENSE" })).ok, false);
        await assert.rejects(categories.listCategories, /Complete account setup/);
        await assert.rejects(() => transactions.listTransactions({ month }), /Complete account setup/);
        bindWebFixture(prisma, user);

        const simultaneous = await Promise.all([
          nativeCategory("PHASE B transport", "EXPENSE"),
          categories.createCategory({ name: "phase b transport", type: "EXPENSE" }),
        ]);
        assert.equal(Number(simultaneous[0].status === 201) + Number(simultaneous[1].ok), 1);
        const expenseCategory = await data<{ id: string }>(await nativeCategory("Fictional expense", "EXPENSE", ["Rail", "Bus"]), 201);
        const incomeCategory = await data<{ id: string }>(await nativeCategory("Fictional income", "INCOME"), 201);
        const categoryGet = (id: string, token?: string) =>
          call(() => api.readFinanceRecord("category")(request(`categories/${id}`, "GET", undefined, undefined, token), params(id)));
        const category = await data<{
          id: string; revision: string; subcategories: { id: string; name: string }[];
        }>(await categoryGet(expenseCategory.id), 200);
        assert.equal((await categories.listCategories()).find(({ id }) => id === category.id)?.revision, category.revision);
        const rail = category.subcategories.find((row) => row.name === "Rail")!;
        const bus = category.subcategories.find((row) => row.name === "Bus")!;
        assert.equal((await categoryGet(expenseCategory.id, foreign.token)).status, 404);
        const swapped = await call(() => api.categoryEdit(request(`categories/${category.id}`, "PATCH", {
          revision: category.revision, renamed: [{ id: rail.id, name: bus.name }, { id: bus.id, name: rail.name }], added: [], removed: [],
        }, randomUUID()), params(category.id)));
        assert.equal(swapped.status, 200);
        assert.equal((await prisma.subcategory.findUniqueOrThrow({ where: { id: rail.id } })).name, "Bus");

        const expense = { ...expensePayload, categoryId: expenseCategory.id, subcategoryId: rail.id };
        const createKey = randomUUID();
        const created = await data<{ id: string }>(await call(() => create.transactionsPost(request("transactions", "POST", expense, createKey))), 201);
        const income = await data<{ id: string }>(await call(() => create.transactionsPost(request("transactions", "POST",
          { ...expense, amount: "0.01", type: "INCOME", categoryId: incomeCategory.id, subcategoryId: null }, randomUUID()))), 201);
        const webRows = await transactions.listTransactions({ month });
        assert.equal(webRows.find((row) => row.id === created.id)?.amount, "999999999999.99");
        assert.equal(webRows.find((row) => row.id === income.id)?.amount, "0.01");
        const totals = await readMonthlyActuals(user, month);
        assert.deepEqual([totals.income, totals.expense, totals.net].map((total) => total.toFixed(2)),
          ["0.01", "999999999999.99", "-999999999999.98"]);
        type History = { items: { id: string; source: string | null; category: { isArchived: boolean } }[]; nextCursor: string | null };
        const history = (query: URLSearchParams, token?: string) =>
          call(() => reads.transactionsGet(request(`transactions?${query}`, "GET", undefined, undefined, token)));
        const pageQuery = new URLSearchParams({ month, limit: "1" });
        const firstPage = await data<History>(await history(pageQuery), 200);
        assert.equal(firstPage.items.length, 1);
        assert.ok(firstPage.nextCursor);
        pageQuery.set("cursor", firstPage.nextCursor);
        const secondPage = await data<History>(await history(pageQuery), 200);
        assert.equal(secondPage.items.length, 1);
        assert.deepEqual(new Set([firstPage.items[0].id, secondPage.items[0].id]), new Set([created.id, income.id]));
        assert.equal(secondPage.nextCursor, null);
        assert.equal((await history(pageQuery, foreign.token)).status, 400);
        pageQuery.set("type", "INCOME");
        assert.equal((await history(pageQuery)).status, 400);
        const bySubcategory = await data<History>(await history(new URLSearchParams({ month, subcategoryId: rail.id })), 200);
        assert.deepEqual(bySubcategory.items.map(({ id }) => id), [created.id]);
        assert.equal((await history(new URLSearchParams({ month, categoryId: incomeCategory.id, subcategoryId: rail.id }))).status, 422);
        assert.equal((await call(() => create.transactionsPost(request("transactions", "POST",
          { ...expense, amount: "0.009" }, randomUUID())))).status, 422);
        assert.equal((await call(() => create.transactionsPost(request("transactions", "POST",
          { ...expense, type: "INCOME" }, randomUUID())))).status, 422);
        const getTransaction = (id: string, token?: string) =>
          call(() => api.readFinanceRecord("transaction")(request(`transactions/${id}`, "GET", undefined, undefined, token), params(id)));
        type Detail = {
          revision: string; deletionRevision: string; amount: string; source: string | null;
          planned: { id: string; name: string; paymentSource: "GENERATED" | "LINKED" }[];
        };
        const nativeBefore = await data<Detail>(await getTransaction(created.id), 200);
        assert.equal(nativeBefore.revision, webRows.find((row) => row.id === created.id)?.revision);
        assert.equal(webRows.find((row) => row.id === created.id)?.source, expense.source);
        assert.equal((await getTransaction(created.id, foreign.token)).status, 404);
        const successfulWebEdit = await transactions.updateTransaction(created.id, {
          ...expense, subcategoryId: rail.id, note: "Edited through web", source: "Fictional web edit",
        }, nativeBefore.revision);
        assert.ok(successfulWebEdit.ok);
        const afterWebEdit = await data<Detail & { note: string }>(await getTransaction(created.id), 200);
        assert.equal(afterWebEdit.note, "Edited through web");
        assert.equal(afterWebEdit.source, "Fictional web edit");
        const afterWebHistory = await data<History>(await history(new URLSearchParams({ month })), 200);
        assert.equal(afterWebHistory.items.find(({ id }) => id === created.id)?.source, "Fictional web edit");
        assert.notEqual(afterWebEdit.revision, nativeBefore.revision);
        const nativeEdit = () => call(() => api.transactionEdit(request(`transactions/${created.id}`, "PATCH", {
          revision: afterWebEdit.revision, transaction: { ...expense, amount: "20.05", localDate: "2026-04-01" },
        }, randomUUID()), params(created.id)));
        const webEdit = () => transactions.updateTransaction(created.id, {
          ...expense, subcategoryId: rail.id, amount: "21.05", localDate: "2026-04-01",
        }, afterWebEdit.revision);
        const [mobileResult, webResult] = await Promise.all([nativeEdit(), webEdit()]);
        assert.equal(Number(mobileResult.status === 200) + Number(webResult.ok), 1);
        if (!webResult.ok) assert.match(webResult.error, /changed/);
        else assert.equal(mobileResult.status, 409);
        assert.equal((await data<Detail>(await getTransaction(created.id), 200)).amount, webResult.ok ? "21.05" : "20.05");
        assert.equal((await transactions.listTransactions({ month })).some((row) => row.id === created.id), false);

        const bill = await prisma.plannedBill.create({
          data: { userId: user, categoryId: expenseCategory.id, subcategoryId: rail.id, dueDayOfMonth: 10, amount: "20.00", name: "Fictional recurring bill" },
        });
        const linkedBefore = await data<Detail>(await getTransaction(created.id), 200);
        const openWebEditor = (await transactions.listTransactions({ month: "2026-04", categoryId: expenseCategory.id }))
          .find(({ id }) => id === created.id);
        assert.ok(openWebEditor);
        assert.equal(openWebEditor.deletionRevision, linkedBefore.deletionRevision);
        const { readPlanningItem, readPlanningCandidates } = await import("../../lib/server/planning-records");
        const { webFinanceReader } = await import("../../lib/server/web-finance-store");
        const billItem = await readPlanningItem(webFinanceReader, user, "BILL", bill.id, "2026-04", localDate);
        assert.ok(billItem);
        const candidates = await readPlanningCandidates(webFinanceReader, user, "BILL", bill.id, "2026-04", localDate, billItem.monthRevision, Buffer.alloc(32));
        assert.equal(candidates.status, "read");
        const candidate = candidates.items.find((row) => row.id === created.id);
        assert.ok(candidate);
        assert.ok((await planned.linkExistingTransactionToPlannedBill({ plannedBillId: bill.id, month: "2026-04",
          transactionId: created.id, revision: billItem.monthRevision, candidateRevision: candidate.revision })).ok);
        const linked = await data<Detail>(await getTransaction(created.id), 200);
        assert.equal(linked.planned[0]?.name, bill.name);
        assert.equal(linked.planned[0]?.paymentSource, "LINKED");
        assert.notEqual(linked.deletionRevision, linkedBefore.deletionRevision);
        assert.equal(linked.revision, openWebEditor.revision);
        const staleWebDelete = await transactions.deleteTransaction(created.id, openWebEditor.deletionRevision);
        assert.equal(staleWebDelete.ok, false);
        assert.match(staleWebDelete.error, /changed/);
        assert.equal(await prisma.plannedBillOccurrence.count({ where: { plannedBillId: bill.id, transactionId: created.id } }), 1);
        bindWebFixture(prisma, other);
        assert.deepEqual(await transactions.listTransactions({ month: "2026-04", categoryId: expenseCategory.id }), []);
        const foreignWebDelete = await transactions.deleteTransaction(created.id, linked.deletionRevision);
        assert.equal(foreignWebDelete.ok, false);
        assert.match(foreignWebDelete.error, /not found/);
        bindWebFixture(prisma, user);
        assert.equal((await call(() => api.transactionEdit(request(`transactions/${created.id}`, "PATCH", {
          revision: linked.revision, transaction: { ...expense, type: "INCOME", categoryId: incomeCategory.id,
            subcategoryId: null, localDate: "2026-04-01" },
        }, randomUUID()), params(created.id)))).status, 422);
        const removeTransaction = (revision: string, key: string, token?: string) =>
          call(() => api.transactionDelete(request(`transactions/${created.id}`, "DELETE", { revision }, key, token), params(created.id)));
        assert.equal((await removeTransaction(linkedBefore.deletionRevision, randomUUID())).status, 409);
        const deletionKey = randomUUID();
        assert.equal((await removeTransaction(linked.deletionRevision, deletionKey)).status, 200);
        assert.equal((await removeTransaction(linked.deletionRevision, deletionKey)).status, 200);
        assert.equal((await removeTransaction(linked.deletionRevision, deletionKey, foreign.token)).status, 404);
        assert.equal(await prisma.plannedBillOccurrence.count({ where: { plannedBillId: bill.id } }), 0);
        assert.ok(await prisma.plannedBill.findUnique({ where: { id: bill.id } }));
        assert.equal((await call(() => create.transactionsPost(request("transactions", "POST", expense, createKey)))).status, 201);
        assert.equal(await prisma.transaction.count({ where: { id: created.id } }), 0);

        const webCreated = await transactions.createTransaction({ ...expense, amount: "7.20", subcategoryId: rail.id });
        assert.ok(webCreated.ok);
        const webCreatedId = webCreated.data.id;
        const currentCategory = await data<typeof category>(await categoryGet(category.id), 200);
        const lifecycle = (archived: boolean, revision: string) => call(() => api.categoryLifecycle(
          request(`categories/${category.id}/lifecycle`, "POST", { archived, revision }, randomUUID()), params(category.id)));
        assert.equal((await lifecycle(true, currentCategory.revision)).status, 200);
        assert.equal((await lifecycle(false, currentCategory.revision)).status, 409);
        const archived = await data<typeof category>(await categoryGet(category.id), 200);
        assert.equal((await call(() => create.transactionsPost(request("transactions", "POST", expense, randomUUID())))).status, 422);

        const archivedResults = await data<History>(await history(new URLSearchParams({ month, categoryId: category.id })), 200);
        assert.deepEqual(archivedResults.items.map(({ id, category }) => [id, category.isArchived]), [[webCreatedId, true]]);
        const archivedTransaction = await data<Detail>(await getTransaction(webCreatedId), 200);
        assert.equal(archivedTransaction.amount, "7.20");
        assert.equal((await call(() => api.transactionEdit(request(`transactions/${webCreatedId}`, "PATCH", {
          revision: archivedTransaction.revision, transaction: { ...expense, amount: "7.22", note: "Edited while archived",
            source: "Fictional native edit" },
        }, randomUUID()), params(webCreatedId)))).status, 200);
        const nativeEditedRow = (await transactions.listTransactions({ month })).find(({ id }) => id === webCreatedId);
        assert.ok(nativeEditedRow);
        assert.equal(nativeEditedRow.source, "Fictional native edit");
        assert.ok((await transactions.updateTransaction(webCreatedId, {
          ...expense, amount: "7.22", subcategoryId: rail.id, source: "", note: "Edited while archived",
        }, nativeEditedRow.revision)).ok);
        assert.equal((await data<Detail>(await getTransaction(webCreatedId), 200)).source, null);
        assert.equal((await transactions.listTransactions({ month })).find(({ id }) => id === webCreatedId)?.source, null);

        assert.equal((await lifecycle(false, archived.revision)).status, 200);
        const restored = await data<typeof category>(await categoryGet(category.id), 200);
        assert.equal((await call(() => api.categoryEdit(request(`categories/${category.id}`, "PATCH", {
          revision: restored.revision, renamed: [], added: [], removed: [rail.id],
        }, randomUUID()), params(category.id)))).status, 200);
        assert.equal((await prisma.plannedBill.findUniqueOrThrow({ where: { id: bill.id } })).subcategoryId, null);
        assert.equal((await prisma.transaction.findUniqueOrThrow({ where: { id: webCreatedId } })).subcategoryId, null);

        const template = await prisma.plannedIncome.create({
          data: { userId: user, categoryId: incomeCategory.id, expectedDayOfMonth: 10, amount: "20.00", name: "Fictional recurring income" },
        });
        const incomeItem = await readPlanningItem(webFinanceReader, user, "INCOME", template.id, month, localDate);
        assert.ok(incomeItem);
        assert.ok((await plannedIncome.markPlannedIncomeReceived({
          plannedIncomeId: template.id, month, localDate, amount: "20.00", revision: incomeItem.monthRevision,
        })).ok);
        const generated = await prisma.plannedIncomeOccurrence.findFirstOrThrow({ where: { plannedIncomeId: template.id } });
        assert.ok(generated.transactionId);
        const generatedDetail = await data<Detail>(await getTransaction(generated.transactionId), 200);
        assert.equal(generatedDetail.planned[0]?.paymentSource, "GENERATED");
        const changeGeneratedType = await transactions.updateTransaction(generated.transactionId, { ...expense, subcategoryId: undefined },
          generatedDetail.revision);
        assert.ok(!changeGeneratedType.ok);
        assert.match(changeGeneratedType.error, /associated with a planned occurrence/);
        const generatedWebEditor = (await transactions.listTransactions({ month, type: "INCOME" }))
          .find(({ id }) => id === generated.transactionId);
        assert.ok(generatedWebEditor);
        assert.equal(generatedWebEditor.deletionRevision, generatedDetail.deletionRevision);
        assert.equal((await transactions.deleteTransaction(generated.transactionId, generatedDetail.revision)).ok, false);
        assert.equal((await transactions.deleteTransaction(generated.transactionId, generatedWebEditor.deletionRevision)).ok, true);
        assert.equal(await prisma.plannedIncomeOccurrence.count({ where: { plannedIncomeId: template.id } }), 0);
        assert.ok(await prisma.plannedIncome.findUnique({ where: { id: template.id } }));

        const ordinary = await data<Detail>(await getTransaction(income.id), 200);
        assert.equal(ordinary.planned.length, 0);
        assert.equal((await call(() => api.transactionDelete(request(`transactions/${income.id}`, "DELETE",
          { revision: ordinary.deletionRevision }, randomUUID()), params(income.id)))).status, 200);
        assert.equal((await getTransaction(income.id)).status, 404);

        const categoryByKey = (name: string, key: string, executor = owned) => call(() => api.categoryCreate(
          request("categories", "POST", { name, type: "INCOME" }, key)), executor);
        const reconcile = (key: string, token?: string, operation = "category.create") => call(() => api.financeReconcile(
          request("finance/reconcile", "POST", { operation }, key, token)));
        let committedReceipt = false;
        const afterCommit = await ownedPool(fixture, {
          async query(sql, _pid, forward) {
            if (sql.trim() === "BEGIN ISOLATION LEVEL READ COMMITTED") committedReceipt = false;
            if (/INSERT INTO "MobileWriteReceipt"/.test(sql)) committedReceipt = true;
            if (sql === "COMMIT" && committedReceipt) {
              await forward();
              throw new Error("Fixture suppressed the COMMIT acknowledgement");
            }
            return forward();
          },
        });
        const lostKey = randomUUID();
        assert.equal((await categoryByKey("Committed fictional category", lostKey, afterCommit)).status, 503);
        const lostResult = await data<{ status: string; id: string }>(await reconcile(lostKey), 200);
        assert.equal(lostResult.status, "recorded");
        assert.deepEqual(await data<{ id: string }>(await categoryByKey("Committed fictional category", lostKey), 201), { id: lostResult.id });
        assert.equal((await categoryByKey("Different fictional category", lostKey)).status, 409);
        assert.deepEqual(await data(await reconcile(lostKey, foreign.token), 200), { status: "closed" });
        assert.equal(await prisma.category.count({ where: { id: lostResult.id, userId: user } }), 1);

        const beforeCommit = await ownedPool(fixture, {
          async query(sql, _pid, forward) {
            if (/INSERT INTO "MobileWriteReceipt"/.test(sql)) throw new Error("Fixture stopped the write before COMMIT");
            return forward();
          },
        });
        const closedKey = randomUUID();
        assert.equal((await categoryByKey("Rolled back fictional category", closedKey, beforeCommit)).status, 503);
        assert.deepEqual(await data(await reconcile(closedKey), 200), { status: "closed" });
        assert.equal((await categoryByKey("Rolled back fictional category", closedKey)).status, 409);
        assert.equal(await prisma.category.count({ where: { userId: user, name: "Rolled back fictional category" } }), 0);

        async function recoverWrite<T extends object, State>(scenario: {
          operation: string;
          id: string;
          input: T;
          conflicting: T;
          submit: (input: T, key: string, executor?: typeof owned) => Promise<Response>;
          read: () => Promise<State>;
          before: State;
          after: State;
        }) {
          const { submit, input, conflicting, read, operation, id, before, after } = scenario;
          const rejectedKey = randomUUID();
          assert.equal((await submit(input, rejectedKey, beforeCommit)).status, 503);
          assert.deepEqual(await read(), before);
          assert.deepEqual(await data(await reconcile(rejectedKey, own.token, operation), 200), { status: "closed" });
          assert.equal((await submit(input, rejectedKey)).status, 409);
          assert.equal((await submit(conflicting, rejectedKey)).status, 409);
          assert.deepEqual(await read(), before);

          const recordedKey = randomUUID();
          assert.equal((await submit(input, recordedKey, afterCommit)).status, 503);
          assert.deepEqual(await read(), after);
          assert.deepEqual(await data(await reconcile(recordedKey, own.token, operation), 200), { status: "recorded", id });
          assert.deepEqual(await data(await submit(input, recordedKey), 200), { id });
          assert.equal((await submit(conflicting, recordedKey)).status, 409);
          assert.deepEqual(await read(), after);
        }

        const recoverCategory = await data<typeof category>(await categoryGet(lostResult.id), 200);
        const recoveredNames = async () => {
          const { subcategories } = await data<typeof category>(await categoryGet(recoverCategory.id), 200);
          return subcategories.map(({ name }) => name);
        };
        const categoryPath = `categories/${recoverCategory.id}`;
        const categoryInput = { revision: recoverCategory.revision, renamed: [], added: ["Fictional recovery"], removed: [] };
        await recoverWrite({
          operation: "category.update", id: recoverCategory.id, input: categoryInput,
          conflicting: { ...categoryInput, added: ["Conflicting edit"] },
          submit: (input, key, executor) => call(() => api.categoryEdit(
            request(categoryPath, "PATCH", input, key), params(recoverCategory.id)), executor),
          read: recoveredNames, before: [], after: ["Fictional recovery"],
        });

        type CategoryStatus = { revision: string; isArchived: boolean };
        const getCategoryStatus = async () => data<CategoryStatus>(await categoryGet(recoverCategory.id), 200);
        for (const archived of [true, false]) {
          const lifecycleInput = { revision: (await getCategoryStatus()).revision, archived };
          await recoverWrite({
            operation: "category.lifecycle", id: recoverCategory.id, input: lifecycleInput,
            conflicting: { ...lifecycleInput, archived: !archived },
            submit: (input, key, executor) => call(() => api.categoryLifecycle(
              request(categoryPath + "/lifecycle", "POST", input, key), params(recoverCategory.id)), executor),
            read: async () => (await getCategoryStatus()).isArchived, before: !archived, after: archived,
          });
        }

        const toDelete = await data<Detail>(await getTransaction(webCreatedId), 200);
        await recoverWrite({
          operation: "transaction.delete", id: webCreatedId, input: { revision: toDelete.deletionRevision },
          conflicting: { revision: toDelete.revision },
          submit: (input, key, executor) => call(() => api.transactionDelete(
            request(`transactions/${webCreatedId}`, "DELETE", input, key), params(webCreatedId)), executor),
          read: () => prisma.transaction.count({ where: { userId: user, id: webCreatedId } }), before: 1, after: 0,
        });
        await fixture.clean(new Set([...owned.pids, ...afterCommit.pids, ...beforeCommit.pids]));

        await fixture.observer.query('UPDATE "MobileSession" SET "accessExpiresAt" = "createdAt" + interval \'1 second\' WHERE "id" = $1',
          [foreign.sessionId]);
        assert.equal((await categoryGet(category.id, foreign.token)).status, 401);
        await fixture.observer.query('UPDATE "MobileSession" SET "revokedAt" = clock_timestamp() WHERE "id" = $1', [own.sessionId]);
        assert.equal((await categoryGet(category.id)).status, 401);
      } finally {
        await prisma.$disconnect();
        await pool.end();
        await fixture.observer.query('DELETE FROM "Transaction" WHERE "userId" = ANY($1::text[])', [ids]);
        await fixture.observer.query('DELETE FROM "PlannedBill" WHERE "userId" = ANY($1::text[])', [ids]);
        await fixture.observer.query('DELETE FROM "PlannedIncome" WHERE "userId" = ANY($1::text[])', [ids]);
        await fixture.observer.query('DELETE FROM "User" WHERE "id" = ANY($1::text[])', [ids]);
        await fixture.observer.query('TRUNCATE "MobileRateLimitBucket"');
        await fixture.observer.query('UPDATE "MobileRateLimitCapacity" SET "bucketCount" = 0 WHERE "id" = 1');
      }
    }, 3), 45_000);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}
