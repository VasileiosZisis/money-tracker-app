import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import { bindWebFixture, mobileContext } from "./bridges";
import type { RunCase } from "./cases";
import { createFixturePool, fixtureIdentitySql, requireFixtureIdentity, withFixture } from "./fixture";
import { ownedPool } from "./owned-pool";
import type { FixtureTarget } from "./target";

const localDate = "2026-12-15";
const currentMonth = "2026-12";
const timeZone = "Europe/Chisinau";
const reference = new Date("2026-12-14T22:30:00Z");
const volume = 120_000;
type InsightsQuery = { period?: 3 | 6 | 12; categoryId?: string; changeWindow?: 1 | 3 | 6; changeMonth?: string };
// Test the real native decoder without introducing Expo's ambient types into the web build.
const loadMobile = createRequire(import.meta.url);
const { createAccountApi } = loadMobile("../../mobile/src/auth/account-api.ts") as {
  createAccountApi(origin: string, fetch: (url: string, init?: RequestInit) => Promise<Response>): {
    insights(query: InsightsQuery, token: string, signal: AbortSignal): Promise<unknown>;
  };
};
const { cashFlowPresentation, inspectedCashFlowMonth } = loadMobile("../../mobile/src/finance/insights-cash-flow.ts") as {
  cashFlowPresentation(data: unknown): { typical: { tone: string } | null; points: { incomplete: boolean; exact: { value: string }[] }[] };
  inspectedCashFlowMonth(months: unknown[], remembered?: string): { month: string } | undefined;
};

function search(options: InsightsQuery) {
  return "?" + new URLSearchParams(Object.entries(options).map(([key, value]) => [key, String(value)]));
}

export async function phaseECases(target: FixtureTarget, run: RunCase) {
  const settings = { MOBILE_AUTH_API_ENABLED: "true", MOBILE_RATE_LIMIT_KEY_SECRET: randomBytes(32).toString("base64url"),
    VERCEL: "1", VERCEL_ENV: "preview" };
  const previous = Object.fromEntries(Object.keys(settings).map((name) => [name, process.env[name]]));
  Object.assign(process.env, settings);
  try {
    await run("Phase E all seven legacy web analyses, mobile transport isolation, and bounded read performance", () =>
      withFixture(target, async (fixture) => {
        const pool = createFixturePool(target, { max: 3 });
        const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
        requireFixtureIdentity(await prisma.$queryRawUnsafe(fixtureIdentitySql), target);
        const owned = await ownedPool(fixture, { query: async (sql, _pid, forward) => {
          const result = await forward();
          return /^SELECT date_trunc\('milliseconds', clock_timestamp\(\)\) AS "now"$/.test(sql.trim())
            ? { ...result, rows: [{ now: reference }] } : result;
        } });
        const { insightsGet, serializeInsights } = await import("../../lib/api/v1/insights");
        const route = await import("../../app/api/v1/insights/route");
        const { loadInsights, webInsightsReader } = await import("../../lib/server/insights-reads");
        const { insightsStatements } = await import("../../lib/server/insights-statements");
        const builders = await import("../../lib/insights/spending-history");
        const { buildLongTermPatternsInsight } = await import("../../lib/insights/long-term-patterns");
        const { buildUnusualMonthsInsight } = await import("../../lib/insights/unusual-months");
        const { getLocalDateInTimeZone } = await import("../../lib/dates/time-zone");
        const { createMobileToken, digestMobileToken } = await import("../../lib/auth/mobile/credentials");
        const accountIds: string[] = [];

        async function account(ready = true) {
          const userId = randomUUID();
          await prisma.user.create({ data: { id: userId, currency: "EUR", timeZone, hasCompletedSetup: ready } });
          accountIds.push(userId);
          const token = createMobileToken("access");
          const sessionId = randomUUID();
          await fixture.observer.query(`INSERT INTO "MobileSession"
            ("id", "userId", "createdAt", "absoluteExpiresAt", "accessTokenDigest", "accessExpiresAt")
            VALUES ($1, $2, now(), now() + interval '1 day', $3, now() + interval '40 minutes')`,
          [sessionId, userId, digestMobileToken("access", token)]);
          return { userId, token, sessionId };
        }

        function category(userId: string, name: string, type: "EXPENSE" | "INCOME" = "EXPENSE",
          createdAt = new Date("2023-01-01T00:00:00Z"), isArchived = false) {
          return prisma.category.create({ data: { userId, name, type, createdAt, isArchived } });
        }

        function request(path: string, token?: string, method = "GET") {
          return new Request("https://fixture.invalid/api/v1/insights" + path, { method,
            headers: token ? { authorization: "Bearer " + token } : {} });
        }

        function get(path: string, token?: string) {
          return mobileContext.run(owned.execute, () => insightsGet(request(path, token)));
        }

        // This is the pre-E1 web page's raw Prisma projection and builder wiring.
        // It intentionally does not use the snapshot SQL or the shared reader.
        async function legacy(userId: string, { period = 6, categoryId, changeWindow, changeMonth }: InsightsQuery) {
          const [refs, first, transactions] = await Promise.all([
            prisma.category.findMany({ where: { userId, type: "EXPENSE" },
              select: { id: true, name: true, isArchived: true, createdAt: true } }),
            prisma.transaction.findFirst({ where: { userId, localDate: { lte: localDate } },
              select: { localDate: true }, orderBy: { localDate: "asc" } }),
            prisma.transaction.findMany({ where: { userId, localDate: { gte: "2024-12-01", lte: localDate } },
              select: { type: true, amount: true, localDate: true, categoryId: true } }),
          ]);
          const categories = refs.map(({ createdAt, ...row }) => ({ ...row,
            createdMonth: getLocalDateInTimeZone(timeZone, createdAt).slice(0, 7) }));
          const selected = categories.find(({ id }) => id === categoryId);
          const data = { categories, transactions, currentMonth, period, firstActivityMonth: first?.localDate.slice(0, 7) ?? null };
          return { count: transactions.length, expected: {
            monthlyResult: builders.buildMonthlyResultInsight(data), consistency: builders.buildIncomeSpendingConsistencyInsight(data),
            composition: builders.buildSpendingCompositionInsight(data),
            categoryTrend: selected ? builders.buildSpendingInsight({ ...data, categoryId: selected.id, categoryCreatedMonth: selected.createdMonth }) : null,
            drivers: builders.buildSpendingChangeInsight({ ...data, requestedWindow: changeWindow, requestedTargetMonth: changeMonth }),
            unusualMonths: buildUnusualMonthsInsight(data), yearOverYear: buildLongTermPatternsInsight(data),
          } };
        }

        async function verify({ userId, token }: Awaited<ReturnType<typeof account>>, options: InsightsQuery) {
          const start = performance.now();
          const { expected, count } = await legacy(userId, options);
          const legacyMs = performance.now() - start;
          bindWebFixture(prisma, userId);
          const web = await loadInsights(webInsightsReader, { userId, currency: "EUR", timeZone, localDate }, {
            ...options, period: options.period ?? 6, changeWindow: options.changeWindow?.toString(),
          });
          assert.deepEqual({ monthlyResult: web.monthlyResult, consistency: web.consistency, composition: web.composition,
            categoryTrend: web.categoryTrend, drivers: builders.spendingChangeForWeb(web.drivers),
            unusualMonths: web.unusualMonths, yearOverYear: web.yearOverYear }, expected);
          const response = await get(search(options), token);
          assert.equal(response.status, 200);
          const { data: mobile } = await response.json() as { data: ReturnType<typeof serializeInsights> };
          assert.deepEqual(mobile, serializeInsights(web));
          const api = createAccountApi("https://fixture.invalid", async (url, init) =>
            mobileContext.run(owned.execute, () => insightsGet(new Request(url, init))));
          const native = await api.insights(options, token, new AbortController().signal);
          assert.deepEqual(native, mobile);
          const cashFlow = cashFlowPresentation(native);
          assert.equal(cashFlow.points.length, web.monthlyResult.months.length);
          assert.deepEqual(cashFlow.points.map(({ incomplete }) => incomplete), expected.monthlyResult.months.map(({ isCurrentMonth }) => isCurrentMonth));
          assert.equal(inspectedCashFlowMonth(mobile.monthlyResult.months)?.month, web.monthlyResult.months.at(-1)?.month);
          return { mobile, count, legacyMs };
        }

        async function measure(label: string, acct: Awaited<ReturnType<typeof account>>, options: InsightsQuery, count: number, legacyMs: number) {
          const samples: number[] = [];
          const query = search(options);
          let bytes = 0;
          for (let i = 0; i < 13; i++) {
            const start = performance.now();
            const result = await get(query, acct.token);
            assert.equal(result.status, 200);
            bytes = Buffer.byteLength(await result.text());
            if (i > 0) samples.push(performance.now() - start);
          }
          samples.sort((left, right) => left - right);
          process.stdout.write(`E1 ${label}: ${count} actuals; legacy Prisma read + builders ${legacyMs.toFixed(1)} ms; ` +
            `mobile route + JSON 12 warm runs p50 ${((samples[5] + samples[6]) / 2).toFixed(1)} ms, ` +
            `p95/max ${samples[11].toFixed(1)} ms; ${bytes} bytes\n`);
        }

        try {
          const representative = await account();
          const high = await account();
          const thin = await account();
          const empty = await account();
          const incomplete = await account(false);
          const retired = await category(representative.userId, "Fictional archived expense", "EXPENSE", undefined, true);
          const recent = await category(representative.userId, "Fictional recent expense", "EXPENSE", new Date("2026-10-31T22:30:00Z"));
          const income = await category(representative.userId, "Fictional income", "INCOME");
          const olderThanTracking = await category(thin.userId, "Created before tracking");
          const limited = await category(thin.userId, "One completed category month", "EXPENSE", new Date("2026-11-01T00:00:00Z"));
          const thinIncome = await category(thin.userId, "First income", "INCOME");
          const highExpenses = Array.from({ length: 48 }, (_, index) => ({
            id: randomUUID(), userId: high.userId, name: `Fictional high volume expense ${index + 1}`,
            type: "EXPENSE" as const, createdAt: new Date("2023-01-01T00:00:00Z"),
          }));
          await prisma.category.createMany({ data: highExpenses });
          const highIncome = await category(high.userId, "High volume income", "INCOME");
          const create = (userId: string, type: "EXPENSE" | "INCOME", categoryId: string, localDate: string, amount: string) =>
            ({ userId, type, categoryId, localDate, amount });
          const rows = [
            create(representative.userId, "INCOME", income.id, "2023-03-08", "10.00"),
            create(representative.userId, "EXPENSE", retired.id, "2026-06-01", "100.00"),
            create(representative.userId, "EXPENSE", retired.id, "2026-09-01", "99.99"),
            create(representative.userId, "EXPENSE", recent.id, "2026-06-15", "5.01"),
            create(representative.userId, "EXPENSE", recent.id, "2026-10-30", "5.00"),
            create(representative.userId, "EXPENSE", recent.id, "2026-11-02", "0.01"),
            create(representative.userId, "EXPENSE", recent.id, "2026-12-15", "7.01"),
            create(representative.userId, "EXPENSE", recent.id, "2026-12-16", "8000.00"),
            create(thin.userId, "INCOME", thinIncome.id, "2026-12-14", "9.00"),
          ];
          for (let age = 1; age <= 24; age++) {
            const month = new Date(Date.UTC(2026, 11 - age, 1)).toISOString().slice(0, 7);
            rows.push(create(representative.userId, "INCOME", income.id, month + "-09", age === 10 ? "1.00" : "650.00"));
            if (age > 6 && age <= 12) {
              rows.push(create(representative.userId, "EXPENSE", retired.id, month + "-12", age === 10 ? "950.00" : "25.00"));
            }
            for (let day = 1; day <= 25; day++) {
              rows.push(create(representative.userId, "EXPENSE", retired.id, `${month}-${String(day).padStart(2, "0")}`, "0.12"));
            }
          }
          await prisma.transaction.createMany({ data: rows });
          await fixture.observer.query(`INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "updatedAt")
            SELECT $1 || ':' || i, $1, CASE WHEN i % 4 = 0 THEN 'INCOME'::"TransactionType" ELSE 'EXPENSE'::"TransactionType" END,
              CASE WHEN i = 1 THEN 999999999999.99 ELSE (i % 997 + 1)::numeric / 100 END,
              to_char(date '2024-12-01' + (i % 741), 'YYYY-MM-DD'), CASE WHEN i % 4 = 0 THEN $2 ELSE ($3::text[])[1 + ((i / 4) % 48)] END, now()
            FROM generate_series(1, $4::int) AS i`, [high.userId, highIncome.id, highExpenses.map(({ id }) => id), volume]);

          const representativeOptions = { period: 12, categoryId: recent.id, changeWindow: 3 } as const;
          const baseline = await verify(representative, representativeOptions);
          assert.equal(baseline.mobile.drivers.averageMonthlyChange, "-0.0033333333333333333333");
          assert.equal(baseline.mobile.categoryTrend?.completedMonthCount, 1);
          assert.equal(baseline.mobile.categoryTrend?.currentMonthSpending, "7.01");
          assert.equal(baseline.mobile.categoryTrend?.months[0]?.month, "2026-11");
          assert.equal(baseline.mobile.yearOverYear.hasSufficientHistory, true);
          assert.ok(baseline.mobile.yearOverYear.categories.some((row) => row.categoryId === recent.id && row.hasPartialHistory && row.changePercent === null));
          assert.ok(baseline.mobile.unusualMonths.months.length > 0);
          // Lower the cutoff only in the isolated test statement to exercise the full-row branch.
          const sql = insightsStatements.insightsSnapshot[1];
          const forcedRaw = sql.replace("1000000000000000000::numeric", "1::numeric");
          assert.notEqual(forcedRaw, sql);
          const [raw] = await prisma.$queryRawUnsafe<{ actuals: { amount: string }[] }[]>(
            forcedRaw, representative.userId, "2024-12-01", localDate,
          );
          assert.equal(raw.actuals.length, baseline.count);
          assert.ok(raw.actuals.every(({ amount }) => typeof amount === "string"));
          const pair = await verify(representative, { period: 3, categoryId: retired.id, changeWindow: 1, changeMonth: "2026-04" });
          assert.equal(pair.mobile.drivers.selectedTargetMonth, "2026-04");
          const cashFlowDefault = await verify(representative, {});
          for (const [result, pointCount] of [[pair, 4], [cashFlowDefault, 7], [baseline, 13]] as const) {
            assert.equal(result.mobile.monthlyResult.months.length, pointCount);
            assert.deepEqual(result.mobile.monthlyResult.months.at(-1), {
              month: "2026-12", isCurrentMonth: true, totalIncome: "0.00", totalExpenses: "7.01", result: "-7.01",
            });
          }
          assert.equal((await verify(empty, { period: 12 })).mobile.monthlyResult.months.length, 0);
          const noSpending = await verify(thin, { categoryId: olderThanTracking.id, changeWindow: 6 });
          assert.equal(noSpending.mobile.monthlyResult.completedMonthCount, 0);
          assert.equal(noSpending.mobile.monthlyResult.typicalMonthlyResult, null);
          assert.equal(noSpending.mobile.monthlyResult.months.length, 1);
          assert.equal(noSpending.mobile.categoryTrend?.completedMonthCount, 6);
          assert.equal(noSpending.mobile.categoryTrend?.typicalSpending, "0.00");
          assert.equal(noSpending.mobile.categoryTrend?.hasCategorySpending, false);
          assert.equal(noSpending.mobile.drivers.window, null);
          assert.equal(noSpending.mobile.consistency.income, null);
          assert.equal((await verify(thin, { categoryId: limited.id })).mobile.categoryTrend?.hasLimitedHistory, true);

          assert.equal((await get("", undefined)).status, 401);
          assert.equal((await get("", incomplete.token)).status, 403);
          for (const bad of ["?month=2026-11", "?period=3&period=6", "?categoryId=%FF"]) assert.equal((await get(bad, representative.token)).status, 400);
          for (const bad of ["?period=9", "?categoryId=%00", "?changeWindow=2", "?changeMonth=0000-11"]) assert.equal((await get(bad, representative.token)).status, 422);
          const normal = await get("", representative.token);
          assert.equal(route.GET, insightsGet);
          assert.equal(route.HEAD().status, 405);
          assert.equal(route.OPTIONS().headers.get("allow"), "GET");
          assert.equal(normal.headers.get("cache-control"), "private, no-store");
          assert.ok(normal.headers.get("x-request-id"));
          const normalData = await normal.json();
          for (const id of [olderThanTracking.id, income.id, "missing-category"]) {
            assert.deepEqual(await (await get("?categoryId=" + id, representative.token)).json(), normalData);
          }
          await fixture.observer.query('UPDATE "MobileSession" SET "revokedAt" = now() WHERE "id" = $1', [incomplete.sessionId]);
          assert.equal((await get("", incomplete.token)).status, 401);

          const highOptions = { period: 12, categoryId: highExpenses[0].id, changeWindow: 6 } as const;
          const large = await verify(high, highOptions);
          assert.equal(large.count, volume);
          assert.equal(large.mobile.composition.categories.length, highExpenses.length);
          assert.ok(large.mobile.yearOverYear.expenses?.previousTotal.startsWith("100000"));
          await measure("representative", representative, representativeOptions, baseline.count, baseline.legacyMs);
          await measure("high volume", high, highOptions, large.count, large.legacyMs);
        } finally {
          await prisma.user.deleteMany({ where: { id: { in: accountIds } } });
          await prisma.$disconnect();
          await pool.end();
        }
      }), 120_000);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}
