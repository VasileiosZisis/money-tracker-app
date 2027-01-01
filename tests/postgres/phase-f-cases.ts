import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import { PrismaClient } from "../../generated/prisma/client";

import { bindWebFixture, mobileContext } from "./bridges";
import type { RunCase } from "./cases";
import { withFixture } from "./fixture";
import { gate, ownedPool } from "./owned-pool";
import type { FixtureTarget } from "./target";

export async function phaseFCases(target: FixtureTarget, run: RunCase) {
  let elapsed = 0;
  let bytes = 0;
  await run("Phase F 10,000 rows, 10,000 new categories and subcategories within the bounded executor", () =>
    withFixture(target, async (fixture) => {
      const userId = randomUUID();
      const categories = Array.from({ length: 10_000 }, (_, i) => ({ id: randomUUID(), name: `Category ${i}`, type: "EXPENSE" }));
      const tags = categories.map(({ id }) => ({ id: randomUUID(), categoryId: id, name: "Fixture subcategory" }));
      const transactions = categories.map(({ id }, index) => ({ id: randomUUID(), rowNumber: index + 2, type: "EXPENSE",
        amount: "999999999999.99", localDate: "2026-02-28", categoryId: id, tagId: tags[index].id,
        source: "界".repeat(120), note: "語".repeat(500),
      }));
      const input = JSON.stringify(transactions);
      const categoryInput = JSON.stringify(categories);
      const tagInput = JSON.stringify(tags);
      bytes = Buffer.byteLength(input);
      await fixture.observer.query(`INSERT INTO "User" ("id", "timeZone", "hasCompletedSetup", "updatedAt")
        VALUES ($1, 'UTC', true, now())`, [userId]);
      const owned = await ownedPool(fixture);
      {
        const key = randomUUID();
        const digest = randomBytes(32);
        const start = performance.now();
        const result = await owned.execute(async (tx) => {
          await tx.query("lockFinanceWrites", [userId]);
          assert.equal((await tx.query("insertCsvCategories", [userId, categoryInput])).rowCount, 10_000);
          assert.equal((await tx.query("insertCsvSubcategories", [userId, tagInput])).rowCount, 10_000);
          const { rows } = await tx.query("insertCsvTransactions", [userId, input, "2026-02-01T00:00:00.000Z"]);
          assert.equal((await tx.query("insertCsvOutcome", [userId, key, digest, 10_000, 0, 10_000, 10_000, "2026-02"])).rowCount, 1);
          return rows[0];
        });
        elapsed = performance.now() - start;
        if (result.status === "failed") process.stdout.write(`Phase F feasibility executor status: ${result.reason}\n`);
        assert.deepEqual(result, { status: "committed", value: { importedCount: 10_000, importedMonth: "2026-02", skippedDuplicateCount: 0 } });
        const { rows } = await fixture.observer.query(`SELECT count(*)::int AS count, min("amount")::text AS amount
          FROM "Transaction" WHERE "userId" = $1`, [userId]);
        assert.deepEqual(rows[0], { count: 10_000, amount: "999999999999.99" });
      }
      // The provisioning harness tears down this isolated database after the suite.
    }), 45_000);
  process.stdout.write(`Phase F feasibility: ${bytes} transaction parameter bytes, ${Math.round(elapsed)} ms for acquire, execute and commit.\n`);

  const settings = { MOBILE_AUTH_API_ENABLED: "true", MOBILE_CSV_CONFIRMATION_PAUSED: "false",
    MOBILE_RATE_LIMIT_KEY_SECRET: randomBytes(32).toString("base64url"),
    NEXTAUTH_SECRET: randomBytes(32).toString("base64url"), VERCEL: "1", VERCEL_ENV: "preview" };
  const previous = Object.fromEntries(Object.keys(settings).map((name) => [name, process.env[name]]));
  Object.assign(process.env, settings);
  try {
    await run("Phase F transport, ownership, CSV round-trip, concurrent confirmation and durable recovery", () =>
      withFixture(target, async (fixture) => {
        const prisma = new PrismaClient({ adapter: new PrismaPg(fixture.pool) });
        const owned = await ownedPool(fixture);
        const importRoute = await import("../../app/api/v1/settings/import/route");
        const exportRoute = await import("../../app/api/v1/settings/export/route");
        const timeZoneRoute = await import("../../app/api/v1/settings/time-zone/route");
        const webPreview = await import("../../app/api/import/preview/route");
        const webConfirm = await import("../../app/api/import/confirm/route");
        const webExport = await import("../../app/(app)/settings/export/download/route");
        const { buildCsvForMonth, csvHeader, serializeCsvRow } = await import("../../lib/export/csv");
        const { parseCsvText } = await import("../../lib/import/csv");
        const { createMobileToken, digestMobileToken } = await import("../../lib/auth/mobile/credentials");
        const ids: string[] = [];

        async function account(ready = true) {
          const userId = randomUUID();
          ids.push(userId);
          await prisma.user.create({ data: { id: userId, timeZone: "UTC", hasCompletedSetup: ready } });
          const token = createMobileToken("access");
          await fixture.observer.query(`INSERT INTO "MobileSession" ("id", "userId", "createdAt", "absoluteExpiresAt",
            "accessTokenDigest", "accessExpiresAt") VALUES ($1, $2, now(), now() + interval '1 day', $3, now() + interval '40 minutes')`,
          [randomUUID(), userId, digestMobileToken("access", token)]);
          return { userId, token };
        }

        function execute(handler: (request: Request) => Promise<Response>, request: Request) {
          return mobileContext.run(owned.execute, () => handler(request));
        }

        async function command(token: string, action: string, fields: Record<string, unknown> = {}, key?: string, worker = owned) {
          const request = new Request("https://fixture.invalid/api/v1/settings/import", { method: "POST",
            body: JSON.stringify({ action, ...fields }), headers: { authorization: `Bearer ${token}`, "content-type": "application/json",
              ...(key && { "idempotency-key": key }) },
          });
          return mobileContext.run(worker.execute, () => importRoute.POST(request));
        }

        async function upload(token: string, draftId: string, kind: string, content: string | Uint8Array<ArrayBuffer>, position = 0) {
          return execute(importRoute.PUT, new Request(`https://fixture.invalid/api/v1/settings/import?draft=${draftId}&kind=${kind}&position=${position}`,
            { method: "PUT", body: content, headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" } }));
        }

        async function stage(token: string, contents: string, choices?: (preview: { categoriesToResolve: { key: string }[] }) => unknown) {
          const draftId = randomUUID();
          const fields = { draftId, fileName: "phase-f.csv", mimeType: "text/csv", mapping: {} };
          assert.equal((await command(token, "start", { draftId })).status, 200);
          const bytes = new TextEncoder().encode(contents);
          const size = 1024 * 1024;
          for (let offset = 0; offset < bytes.length; offset += size) {
            assert.equal((await upload(token, draftId, "file", bytes.slice(offset, offset + size), offset / size)).status, 200);
          }
          const parsed = await command(token, "preview", fields);
          assert.equal(parsed.status, 200);
          const { data: preview } = await parsed.json();
          const reviewFields = { ...fields, previewAt: preview.previewAt, previewToken: preview.previewToken };
          assert.equal((await upload(token, draftId, "decisions", JSON.stringify(choices?.(preview) ?? []))).status, 200);
          const reviewed = await command(token, "review", reviewFields);
          assert.equal(reviewed.status, 200);
          const { data: review } = await reviewed.json();
          return { ...reviewFields, reviewToken: review.reviewToken };
        }

        async function stageWeb(contents: string) {
          const form = new FormData();
          form.set("file", new File([contents], "phase-f.csv", { type: "text/csv" }));
          const preview = await webPreview.POST(new Request("https://fixture.invalid/api/import/preview", { method: "POST", body: form }));
          assert.equal(preview.status, 200);
          const { data } = await preview.json();
          return {
            previewAt: data.previewGeneratedAt as string,
            async confirm() {
              const response = await webConfirm.POST(new Request("https://fixture.invalid/api/import/confirm", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ previewGeneratedAt: data.previewGeneratedAt, confirmationToken: data.confirmationToken,
                  rows: data.rowsForConfirmation, categoryResolutions: [] }),
              }));
              assert.equal(response.status, 200);
              return (await response.json()).data;
            },
          };
        }

        try {
          const owner = await account();
          const other = await account();
          const incomplete = await account(false);
          bindWebFixture(prisma, owner.userId);
          const category = await prisma.category.create({ data: { userId: owner.userId, type: "EXPENSE", name: "Fixture" } });
          const otherCategory = await prisma.category.create({ data: { userId: other.userId, type: "EXPENSE", name: "Other owner" } });
          const draftId = randomUUID();
          const fields = { draftId, fileName: "phase-f.csv", mimeType: "application/octet-stream", mapping: {} };
          const csv = '\uFEFFDate,type,category,tags,amount,source,note\r\n\r\n2026-02-28,expense,Fixture,Lunch,999999999999.99,=1+1,"Comma, newline\nand ""quotes"""\r\n' +
            '2026-01-15,EXPENSE,New,Bus,2.50,+1,Note\r\n2026-02-31,EXPENSE,Fixture,,5.00,,invalid date\r\n';
          assert.equal((await command(incomplete.token, "start", fields)).status, 400);
          assert.equal((await command(incomplete.token, "start", { draftId })).status, 403);
          assert.equal((await command(owner.token, "start", { draftId })).status, 200);
          assert.equal((await upload(other.token, draftId, "file", csv)).status, 404);
          assert.equal((await upload(owner.token, draftId, "file", csv)).status, 200);
          assert.equal((await upload(owner.token, draftId, "file", csv)).status, 200);
          assert.equal((await upload(owner.token, draftId, "file", csv + "changed")).status, 409);
          assert.equal((await upload(owner.token, draftId, "file", "x".repeat(1024 * 1024 + 1), 1)).status, 413);
          const previewResponse = await command(owner.token, "preview", fields);
          assert.equal(previewResponse.status, 200);
          const { data: preview } = await previewResponse.json();
          assert.deepEqual(preview.rows.map((row: { rowNumber: number }) => row.rowNumber), [3, 4, 5]);
          assert.equal(preview.rows[2].status, "invalid");
          const form = new FormData();
          form.append("file", new File([csv], "phase-f.csv", { type: "text/csv" }));
          const web = await webPreview.POST(new Request("https://fixture.invalid/api/import/preview", { method: "POST", body: form }));
          assert.deepEqual((await web.json()).data.summary, preview.summary);
          assert.equal(await prisma.transaction.count({ where: { userId: owner.userId } }), 0);

          const reviewFields = { ...fields, previewAt: preview.previewAt, previewToken: preview.previewToken };
          const decisionKey = preview.categoriesToResolve[0].key;
          assert.equal((await upload(owner.token, draftId, "decisions", JSON.stringify([
            { key: decisionKey, action: "map", categoryId: otherCategory.id },
          ]))).status, 200);
          assert.equal((await command(owner.token, "review", reviewFields)).status, 422);
          assert.equal((await command(owner.token, "clear_decisions", { draftId })).status, 200);
          assert.equal((await upload(owner.token, draftId, "decisions", JSON.stringify([
            { key: decisionKey, action: "create", createName: "New" },
          ]))).status, 200);
          const reviewed = await command(owner.token, "review", reviewFields);
          assert.equal(reviewed.status, 200);
          const { data: review } = await reviewed.json();
          assert.equal(review.rowCount, 2);
          const confirmation = { ...reviewFields, reviewToken: review.reviewToken };
          const closedKey = randomUUID();
          assert.equal((await (await command(owner.token, "reconcile", {}, closedKey)).json()).data.status, "closed");
          assert.equal((await command(owner.token, "confirm", confirmation, closedKey)).status, 409);

          const key = randomUUID();
          const concurrent = await Promise.all([command(owner.token, "confirm", confirmation, key), command(owner.token, "confirm", confirmation, key)]);
          const expected = { status: "recorded", importedCount: 2, skippedDuplicateCount: 0, createdCategoryCount: 1,
            createdSubcategoryCount: 2, importedMonth: "2026-02" };
          for (const response of concurrent) assert.deepEqual((await response.json()).data, expected);
          assert.equal(await prisma.transaction.count({ where: { userId: owner.userId } }), 2);
          assert.equal((await command(owner.token, "confirm", { ...confirmation, reviewToken: "1".repeat(64) }, key)).status, 409);
          assert.equal((await (await command(other.token, "reconcile", {}, key)).json()).data.status, "closed");

          const formulaValues = ["=1+1", "+1", "-1", "@SUM(1)", "  =1", "\t+1", "\r-1", "\u0001@SUM(1) café 界"];
          await prisma.transaction.createMany({ data: formulaValues.map((source) => ({ userId: owner.userId, type: "EXPENSE",
            localDate: "2026-02-27", categoryId: category.id, amount: "0.01", source, note: source })) });
          const exported = await execute(exportRoute.GET, new Request("https://fixture.invalid/api/v1/settings/export?month=2026-02",
            { headers: { authorization: `Bearer ${owner.token}` } }));
          assert.equal(exported.status, 200);
          const bytes = Buffer.from(await exported.arrayBuffer());
          const content = bytes.toString("utf8");
          assert.equal(content, await buildCsvForMonth("2026-02"));
          const downloaded = await webExport.GET(new NextRequest("https://fixture.invalid/settings/export/download?month=2026-02"));
          assert.equal(downloaded.status, 200);
          assert.equal(downloaded.headers.get("content-disposition"), 'attachment; filename="transactions-2026-02.csv"');
          assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
          const { headers, rows: exportedRows } = parseCsvText(content);
          assert.deepEqual(headers, ["localDate", "type", "category", "subcategory", "amount", "source", "note"]);
          assert.equal(exportedRows.length, 9);
          assert.ok(exportedRows.every(({ values }) => values[0].startsWith("2026-02-")));
          assert.deepEqual(exportedRows.slice(0, formulaValues.length).map(({ values }) => values.slice(5)),
            formulaValues.map((value) => [value, value]));
          assert.deepEqual(exportedRows.at(-1)?.values, ["2026-02-28", "EXPENSE", "Fixture", "Lunch", "999999999999.99", "=1+1", 'Comma, newline\nand "quotes"']);
          const empty = await execute(exportRoute.GET, new Request("https://fixture.invalid/api/v1/settings/export?month=2026-02",
            { headers: { authorization: `Bearer ${other.token}` } }));
          assert.equal(empty.status, 204);

          const zoneUrl = "https://fixture.invalid/api/v1/settings/time-zone";
          const bearer = { authorization: `Bearer ${owner.token}` };
          const zone = await execute(timeZoneRoute.GET, new Request(zoneUrl, { headers: bearer }));
          assert.equal(zone.status, 200);
          const revision = (await zone.json()).data.revision;
          const update = (timeZone: string) => execute(timeZoneRoute.PATCH, new Request(zoneUrl, { method: "PATCH",
            body: JSON.stringify({ revision, timeZone }), headers: { ...bearer, "content-type": "application/json" },
          }));
          assert.equal((await update("Antarctica/Unknown")).status, 422);
          const updated = await update("Pacific/Kiritimati");
          assert.equal(updated.status, 200);
          assert.equal((await updated.json()).data.timeZone, "Pacific/Kiritimati");
          assert.equal((await update("UTC")).status, 409);
          const mobileMe = await import("../../app/api/v1/me/route");
          const accountRead = await execute(mobileMe.GET, new Request("https://fixture.invalid/api/v1/me", { headers: bearer }));
          assert.equal((await accountRead.json()).data.timeZone, "Pacific/Kiritimati");
          const { getAuthenticatedUserPreferences } = await import("./bridges");
          assert.equal((await getAuthenticatedUserPreferences()).timeZone, "Pacific/Kiritimati");
          assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: other.userId } })).timeZone, "UTC");
          await prisma.transaction.deleteMany({ where: { userId: owner.userId } });
          assert.deepEqual((await (await command(owner.token, "reconcile", {}, key)).json()).data, expected);
          assert.deepEqual((await (await command(owner.token, "confirm", confirmation, key)).json()).data, expected);

          const duplicateCsv = "date,type,category,amount\n" + "2026-03-02,EXPENSE,Fixture,2.50\n".repeat(3);
          const duplicateFields = await stage(owner.token, duplicateCsv);
          await prisma.transaction.create({ data: { userId: owner.userId, type: "EXPENSE", categoryId: category.id, localDate: "2026-03-02", amount: "2.50" } });
          const duplicate = await command(owner.token, "confirm", duplicateFields, randomUUID());
          assert.deepEqual((await duplicate.json()).data, { status: "recorded", importedCount: 2, skippedDuplicateCount: 1,
            createdCategoryCount: 0, createdSubcategoryCount: 0, importedMonth: "2026-03" });
          const deliberatelyNew = await stage(owner.token, duplicateCsv);
          const repeated = await command(owner.token, "confirm", deliberatelyNew, randomUUID());
          assert.deepEqual((await repeated.json()).data, { status: "recorded", importedCount: 3, skippedDuplicateCount: 0,
            createdCategoryCount: 0, createdSubcategoryCount: 0, importedMonth: "2026-03" });
          assert.equal(await prisma.transaction.count({ where: { userId: owner.userId, localDate: "2026-03-02" } }), 6);

          // Two distinct pairs used to produce the same pipe-separated key.
          const recent = { source: "Market|North", note: "Desk" };
          const distinct = { source: "Market", note: "North|Desk" };
          const quotedNote = 'Comma, newline\nand "quotes"';
          const accented = { source: "Référence", note: quotedNote };
          const decomposed = { source: "Re\u0301fe\u0301rence", note: quotedNote };
          const nullable = { source: null, note: null };
          const rows = [distinct, recent, distinct, accented, decomposed, nullable];
          const inputFor = (localDate: string) => [csvHeader, ...rows.map((row) => serializeCsvRow({
            ...row, localDate, type: "EXPENSE", categoryName: category.name, subcategoryName: null, amount: "12.30",
          }))].join("\n");

          for (const transport of ["web", "native"] as const) {
            const localDate = transport === "web" ? "2026-03-05" : "2026-03-06";
            const csv = inputFor(localDate);
            const native = transport === "native" ? await stage(owner.token, csv) : null;
            const web = transport === "web" ? await stageWeb(csv) : null;
            const since = new Date(native?.previewAt ?? web!.previewAt);
            const seed = { userId: owner.userId, categoryId: category.id, type: "EXPENSE" as const, localDate, amount: "12.30" };
            const storedBefore = await prisma.transaction.createManyAndReturn({ data: [
              { ...seed, ...recent, createdAt: since },
              { ...seed, ...accented, createdAt: since },
              { ...seed, source: "", note: "", createdAt: since },
              { ...seed, ...distinct, createdAt: new Date(since.getTime() - 1) },
            ], select: { id: true } });
            const counts = { importedCount: 3, skippedDuplicateCount: 3, createdCategoryCount: 0, createdSubcategoryCount: 0 };
            if (native) {
              const idempotencyKey = randomUUID();
              const result = await command(owner.token, "confirm", native, idempotencyKey);
              const recorded = { status: "recorded", ...counts, importedMonth: "2026-03" };
              assert.deepEqual((await result.json()).data, recorded);
              assert.deepEqual((await (await command(owner.token, "confirm", native, idempotencyKey)).json()).data, recorded);
            } else {
              assert.deepEqual(await web!.confirm(), counts);
            }
            const inserted = await prisma.transaction.findMany({
              where: { userId: owner.userId, localDate, id: { notIn: storedBefore.map(({ id }) => id) } },
              select: { source: true, note: true, amount: true },
            });
            assert.deepEqual(inserted.map(({ amount }) => amount.toFixed(2)), ["12.30", "12.30", "12.30"]);
            assert.equal(inserted.filter(({ source, note }) => source === distinct.source && note === distinct.note).length, 2);
            assert.equal(inserted.filter(({ source, note }) => source === decomposed.source && note === decomposed.note).length, 1);
          }

          const overlapCsv = inputFor("2026-03-07");
          const overlapWeb = await stageWeb(overlapCsv);
          const overlapNative = await stage(owner.token, overlapCsv);
          const overlapKey = randomUUID();
          const [webCounts, mobileResult] = await Promise.all([overlapWeb.confirm(),
            command(owner.token, "confirm", overlapNative, overlapKey)]);
          const { data: mobileCounts } = await mobileResult.json();
          assert.equal(webCounts.importedCount + mobileCounts.importedCount, rows.length);
          assert.equal(webCounts.skippedDuplicateCount + mobileCounts.skippedDuplicateCount, rows.length);
          assert.equal(await prisma.transaction.count({ where: { userId: owner.userId, localDate: "2026-03-07" } }), rows.length);

          const interrupted = await stage(owner.token, inputFor("2026-03-08"));
          const interruptedKey = randomUUID();
          let outcomeInserted = false;
          let commitAcknowledgmentDropped = false;
          const disconnected = await ownedPool(fixture, { query: async (sql, _pid, forward) => {
            const result = await forward();
            if (sql.includes('INSERT INTO "MobileImportOutcome"')) outcomeInserted = true;
            if (outcomeInserted && sql === "COMMIT" && !commitAcknowledgmentDropped) {
              commitAcknowledgmentDropped = true;
              throw new Error("Synthetic connection loss after PostgreSQL acknowledged COMMIT");
            }
            return result;
          } });
          const lost = await command(owner.token, "confirm", interrupted, interruptedKey, disconnected);
          assert.equal(commitAcknowledgmentDropped, true);
          assert.equal(lost.status, 503);
          const recovered = { status: "recorded", importedCount: rows.length, skippedDuplicateCount: 0,
            createdCategoryCount: 0, createdSubcategoryCount: 0, importedMonth: "2026-03" };
          assert.deepEqual((await (await command(owner.token, "reconcile", {}, interruptedKey)).json()).data, recovered);
          assert.deepEqual((await (await command(owner.token, "confirm", interrupted, interruptedKey)).json()).data, recovered);
          assert.equal(await prisma.transaction.count({ where: { userId: owner.userId, localDate: "2026-03-08" } }), rows.length);

          const rollback = await account();
          await prisma.category.create({ data: { userId: rollback.userId, type: "EXPENSE", name: "Fixture" } });
          const previouslySaved = await stage(rollback.token, inputFor("2026-03-08"));
          const previouslySavedKey = randomUUID();
          assert.deepEqual((await (await command(rollback.token, "confirm", previouslySaved, previouslySavedKey)).json()).data, recovered);
          const paused = await stage(rollback.token, inputFor("2026-03-09"));
          const pausedKey = randomUUID();
          try {
            process.env.MOBILE_CSV_CONFIRMATION_PAUSED = "true";
            const blocked = await command(rollback.token, "confirm", paused, pausedKey);
            assert.equal(blocked.status, 503);
            assert.equal((await blocked.json()).error.code, "TEMPORARILY_UNAVAILABLE");
            assert.equal((await command(incomplete.token, "confirm", paused, pausedKey)).status, 403);
            assert.equal(await prisma.mobileImportOutcome.count({ where: { userId: rollback.userId } }), 1);
            assert.equal(await prisma.transaction.count({ where: { userId: rollback.userId, localDate: "2026-03-09" } }), 0);
            assert.deepEqual((await (await command(rollback.token, "reconcile", {}, previouslySavedKey)).json()).data, recovered);
            assert.deepEqual((await (await command(rollback.token, "reconcile", {}, pausedKey)).json()).data, { status: "closed" });
          } finally {
            process.env.MOBILE_CSV_CONFIRMATION_PAUSED = "false";
          }
          assert.equal((await command(rollback.token, "confirm", paused, pausedKey)).status, 409);
          assert.equal(await prisma.transaction.count({ where: { userId: rollback.userId, localDate: "2026-03-09" } }), 0);

          const beforeOperationLock = gate();
          const delayed = await ownedPool(fixture, { query: async (sql, _pid, forward) => {
            if (sql === "SELECT pg_catalog.pg_advisory_xact_lock($1::bigint)") await beforeOperationLock.wait();
            return forward();
          } });
          const delayedKey = randomUUID();
          const admitted = command(rollback.token, "confirm", paused, delayedKey, delayed);
          try {
            const reachedLock = await Promise.race([beforeOperationLock.entered.then(() => true), admitted.then(() => false)]);
            assert.equal(reachedLock, true);
            process.env.MOBILE_CSV_CONFIRMATION_PAUSED = "true";
            assert.deepEqual((await (await command(rollback.token, "reconcile", {}, delayedKey)).json()).data, { status: "closed" });
          } finally {
            beforeOperationLock.open();
            process.env.MOBILE_CSV_CONFIRMATION_PAUSED = "false";
          }
          assert.equal((await admitted).status, 409);
          assert.equal(await prisma.transaction.count({ where: { userId: rollback.userId, localDate: "2026-03-09" } }), 0);

          const failing = await stage(other.token, "date,type,category,amount,subcategory\n2026-02-28,EXPENSE,Rollback,5.00,Trial\n",
            (input) => [{ key: input.categoriesToResolve[0].key, action: "create", createName: "Rollback" }]);
          const badKey = randomUUID();
          const faulty = await ownedPool(fixture, { query: async (sql, _pid, forward) => {
            if (sql.includes('INSERT INTO "MobileImportOutcome"')) throw new Error("Injected guarded outcome write failure");
            return forward();
          } });
          assert.equal((await command(other.token, "confirm", failing, badKey, faulty)).status, 503);
          assert.equal(await prisma.transaction.count({ where: { userId: other.userId } }), 0);
          assert.equal(await prisma.category.count({ where: { userId: other.userId, name: "Rollback" } }), 0);
          assert.equal((await (await command(other.token, "reconcile", {}, badKey)).json()).data.status, "closed");

          const large = await account();
          const targetCategory = await prisma.category.create({ data: { userId: large.userId, type: "EXPENSE", name: "Bulk mapping" } });
          const rawCsv = "date,type,category,amount,source,note\n" + Array.from({ length: 10_000 }, (_, i) =>
            `2026-02-28,EXPENSE,category-${i}-${"x".repeat(1_000)},999999999999.99,${"界".repeat(120)},${"語".repeat(490)}-${i}\n`).join("");
          const largeStart = performance.now();
          const bulk = await stage(large.token, rawCsv, (input) => input.categoriesToResolve.map(({ key: decision }) =>
            ({ key: decision, action: "map", categoryId: targetCategory.id })));
          const bulkResult = await command(large.token, "confirm", bulk, randomUUID());
          if (!bulkResult.ok) {
            const { error } = await bulkResult.clone().json();
            process.stdout.write(`Phase F bulk route rejection: ${bulkResult.status} ${error?.code ?? "unknown"}.\n`);
          }
          assert.deepEqual((await bulkResult.json()).data, { status: "recorded", importedCount: 10_000, skippedDuplicateCount: 0,
            createdCategoryCount: 0, createdSubcategoryCount: 0, importedMonth: "2026-02" });
          assert.equal(await prisma.transaction.count({ where: { userId: large.userId, categoryId: targetCategory.id } }), 10_000);
          process.stdout.write(`Phase F 10,000-row route flow: ${Buffer.byteLength(rawCsv)} CSV bytes, ${Math.round(performance.now() - largeStart)} ms.\n`);

          const privacyDraft = randomUUID();
          assert.equal((await command(other.token, "start", { draftId: privacyDraft })).status, 200);
          assert.equal((await upload(other.token, privacyDraft, "file", csv)).status, 200);
          await prisma.user.update({ where: { id: other.userId }, data: { hasCompletedSetup: false } });
          assert.equal(await prisma.mobileImportChunk.count({ where: { userId: other.userId } }), 0);
          await prisma.user.update({ where: { id: other.userId }, data: { hasCompletedSetup: true } });
          assert.equal((await command(other.token, "start", { draftId: privacyDraft })).status, 200);
          assert.equal((await upload(other.token, privacyDraft, "file", csv)).status, 200);
          await prisma.mobileImportDraft.update({ where: { userId: other.userId }, data: { expiresAt: new Date(0) } });
          assert.equal((await command(other.token, "preview", { ...fields, draftId: privacyDraft })).status, 404);
          const { cleanupCsvDrafts } = await import("../../lib/server/csv-import-draft");
          assert.deepEqual(await mobileContext.run(owned.execute, cleanupCsvDrafts), { status: "cleaned", draftsDeleted: 1 });
          assert.equal(await prisma.mobileImportChunk.count({ where: { userId: other.userId } }), 0);
          assert.equal((await command(other.token, "start", { draftId: privacyDraft })).status, 200);
          assert.equal((await upload(other.token, privacyDraft, "file", csv)).status, 200);
          await prisma.mobileSession.updateMany({ where: { userId: other.userId }, data: { revokedAt: new Date() } });
          assert.equal(await prisma.mobileImportDraft.count({ where: { userId: other.userId } }), 0);
          assert.equal(await prisma.mobileImportChunk.count({ where: { userId: other.userId } }), 0);
        } finally {
          await fixture.observer.query('DELETE FROM "User" WHERE "id" = ANY($1::text[])', [ids]);
        }
      }, 3), 90_000);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}
