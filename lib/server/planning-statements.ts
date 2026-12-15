import "server-only";

const now = "date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC')";
const nextRevision = `GREATEST(${now}, "updatedAt" + interval '1 millisecond')`;

const kinds = [
  { type: "BILL", table: "PlannedBill", key: "plannedBillId", day: "dueDayOfMonth", date: "paidAtLocalDate", handled: "PAID" },
  { type: "INCOME", table: "PlannedIncome", key: "plannedIncomeId", day: "expectedDayOfMonth", date: "receivedAtLocalDate", handled: "RECEIVED" },
] as const;

export function planFingerprint(day: string) {
  return `jsonb_build_array(p."updatedAt", p."name", p."amount"::text, p."${day}", p."isActive",
    p."source", p."note", p."categoryId", c."name", c."isArchived", p."tagId", s."name")::text`;
}

export const plannedTransactionFingerprint = `jsonb_build_array(t."id", t."updatedAt", t."type", t."amount"::text,
  t."localDate", t."categoryId", t."tagId", t."source", t."note")::text`;

export const planCandidateFingerprint =
  `jsonb_build_array(${plannedTransactionFingerprint}, c."name", c."isArchived", s."name")::text`;

export function occurrenceFingerprint(date: string) {
  return `CASE WHEN o."id" IS NOT NULL THEN jsonb_build_array(o."id", o."updatedAt", o."status",
    o."transactionId", o."paymentSource", o."${date}", ${plannedTransactionFingerprint})::text END`;
}

function planRows(kind: typeof kinds[number], monthly: boolean) {
  const { type, table, key, day, date } = kind;
  return `SELECT '${type}' AS "type", p."id", p."name", p."amount"::text, p."${day}" AS "day", p."isActive",
    p."source", p."note", p."categoryId", p."tagId" AS "subcategoryId", c."name" AS "categoryName",
    c."isArchived" AS "categoryArchived", s."name" AS "subcategoryName",
    ${planFingerprint(day)} AS "fingerprint"
    ${monthly ? `, o."status"::text AS "occurrenceStatus", ${occurrenceFingerprint(date)} AS "occurrenceFingerprint",
      CASE WHEN o."id" IS NOT NULL THEN jsonb_build_object(
        'id', o."id", 'origin', o."paymentSource", 'recordedDate', o."${date}",
        'transaction', CASE WHEN t."id" IS NOT NULL THEN jsonb_build_object(
          'id', t."id", 'amount', t."amount"::text, 'localDate', t."localDate",
          'category', tc."name", 'subcategory', ts."name", 'source', t."source", 'note', t."note"
        ) END
      ) END AS "occurrence"` : ""}
    FROM "${table}" p
    JOIN "Category" c ON c."id" = p."categoryId" AND c."userId" = $1
      AND c."type"::text = '${type === "BILL" ? "EXPENSE" : "INCOME"}'
    LEFT JOIN "Tag" s ON s."id" = p."tagId" AND s."categoryId" = c."id"
    ${monthly ? `LEFT JOIN "${table}Occurrence" o
      ON o."${key}" = p."id" AND o."month" = $2 AND o."userId" = $1
    LEFT JOIN "Transaction" t ON t."id" = o."transactionId" AND t."userId" = $1
    LEFT JOIN "Category" tc ON tc."id" = t."categoryId" AND tc."userId" = $1
    LEFT JOIN "Tag" ts ON ts."id" = t."tagId" AND ts."categoryId" = tc."id"` : ""}
    WHERE p."userId" = $1 AND (p."tagId" IS NULL OR s."id" IS NOT NULL)`;
}

const monthlyRows = kinds.map((kind) => planRows(kind, true)).join(" UNION ALL ");
const templates = kinds.map((kind) => planRows(kind, false)).join(" UNION ALL ");
const history = kinds.map(({ type, table, key }) => `
  SELECT '${type}' AS "type", o."${key}" AS "planId", o."id", o."month", o."status"::text,
    o."transactionId", o."paymentSource"::text, o."updatedAt"
  FROM "${table}Occurrence" o
  JOIN "${table}" p ON p."id" = o."${key}" AND p."userId" = $1
  WHERE o."userId" = $1`).join(" UNION ALL ");

function planWrites(kind: typeof kinds[number]) {
  const { table, key, day, date, handled } = kind;
  return {
    create: ["INSERT", `INSERT INTO "${table}" ("userId", "id", "name", "amount", "${day}", "categoryId",
      "tagId", "source", "note", "isActive", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4::numeric, $5, $6, $7, $8, $9, true, ${now}, ${now}) RETURNING "id"`],
    update: ["UPDATE", `UPDATE "${table}" SET "name" = $3, "amount" = $4::numeric, "${day}" = $5,
      "categoryId" = $6, "tagId" = $7, "source" = $8, "note" = $9, "updatedAt" = ${nextRevision}
      WHERE "userId" = $1 AND "id" = $2 RETURNING "id"`],
    active: ["UPDATE", `UPDATE "${table}" SET "isActive" = ($3 = 'true'), "updatedAt" = ${nextRevision}
      WHERE "userId" = $1 AND "id" = $2 RETURNING "id"`],
    delete: ["DELETE", `DELETE FROM "${table}" WHERE "userId" = $1 AND "id" = $2 RETURNING "id"`],
    handle: ["INSERT", `INSERT INTO "${table}Occurrence"
      ("userId", "${key}", "month", "id", "status", "transactionId", "${date}", "paymentSource", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, '${handled}', $5, $6, $7, ${now}, ${now})
      ON CONFLICT ("${key}", "month") DO UPDATE SET "status" = EXCLUDED."status", "transactionId" = EXCLUDED."transactionId",
        "${date}" = EXCLUDED."${date}", "paymentSource" = EXCLUDED."paymentSource", "updatedAt" = ${nextRevision.replace('"updatedAt"', `"${table}Occurrence"."updatedAt"`)}
      WHERE "${table}Occurrence"."userId" = $1 RETURNING "id"`],
    skip: ["INSERT", `INSERT INTO "${table}Occurrence"
      ("userId", "${key}", "month", "id", "status", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, 'SKIPPED', ${now}, ${now})
      ON CONFLICT ("${key}", "month") DO NOTHING RETURNING "id"`],
    undo: ["DELETE", `DELETE FROM "${table}Occurrence" WHERE "userId" = $1 AND "${key}" = $2 AND "id" = $3 RETURNING "id"`],
  } as const;
}
const bills = planWrites(kinds[0]);
const income = planWrites(kinds[1]);

export const planningStatements = {
  planTemplates: ["SELECT", `WITH templates AS (${templates}), history AS (${history}),
    changes AS (SELECT "type", "planId", md5(jsonb_agg(history ORDER BY "id")::text) AS "historyFingerprint",
      COUNT(*)::int AS "occurrenceCount" FROM history GROUP BY "type", "planId")
    SELECT p.*, h."historyFingerprint", COALESCE(h."occurrenceCount", 0) AS "occurrenceCount",
      md5(string_agg(md5(jsonb_build_array(p."type", p."id", p."fingerprint", h."historyFingerprint")::text), '')
        OVER (ORDER BY p."type", p."id" ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)) AS "snapshot"
    FROM templates p LEFT JOIN changes h ON h."type" = p."type" AND h."planId" = p."id"
    WHERE ($2::text IS NULL OR p."type" = $2) AND ($3::text IS NULL OR p."id" = $3)
      AND ($4::boolean IS NULL OR p."isActive" = $4)
    ORDER BY p."type", p."isActive" DESC, p."day", p."name", p."id" LIMIT $5 OFFSET $6`],
  planMonthly: ["SELECT", `WITH plans AS (${monthlyRows}), page AS (
      SELECT * FROM plans WHERE ("isActive" OR "occurrence" IS NOT NULL)
        AND ($3::text IS NULL OR "type" = $3)
        AND ($4::boolean OR "occurrenceStatus" IS NULL)
      ORDER BY "type", ("occurrenceStatus" IS NOT NULL), "occurrence"->'transaction'->>'localDate' DESC NULLS LAST,
        "day", "name", "id" LIMIT $5 OFFSET $6
    )
    SELECT COALESCE((SELECT jsonb_agg(page ORDER BY "type", ("occurrenceStatus" IS NOT NULL),
        "occurrence"->'transaction'->>'localDate' DESC NULLS LAST, "day", "name", "id") FROM page), '[]'::jsonb) AS "items",
      (SELECT COALESCE(md5(string_agg(md5(jsonb_build_array("type", "id", "fingerprint", "occurrenceFingerprint")::text),
        '' ORDER BY "type", "id")), '') FROM plans) AS "snapshot",
      COALESCE(SUM("amount"::numeric) FILTER (WHERE "type" = 'BILL'), 0.00)::text AS "pendingBills",
      COALESCE(SUM("amount"::numeric) FILTER (WHERE "type" = 'INCOME'), 0.00)::text AS "pendingIncome"
    FROM plans WHERE "isActive" AND "occurrenceStatus" IS NULL AND $2 >= $7`],
  planMonthlyDetail: ["SELECT", `SELECT * FROM (${monthlyRows}) p WHERE p."type" = $3 AND p."id" = $4`],
  planCandidates: ["SELECT", `WITH candidates AS (SELECT t."id", t."amount"::text, t."localDate", t."source", t."createdAt"::text AS "createdAt",
      c."name" AS "category", s."name" AS "subcategory", ${planCandidateFingerprint} AS "fingerprint",
      t."categoryId" = $5 AS "sameCategory", COALESCE(t."tagId" = $6, false) AS "sameSubcategory",
      t."amount" = $7::numeric AS "sameAmount"
    FROM "Transaction" t
    JOIN "Category" c ON c."id" = t."categoryId" AND c."userId" = $1
    LEFT JOIN "Tag" s ON s."id" = t."tagId" AND s."categoryId" = c."id"
    WHERE t."userId" = $1 AND t."type" = $2::"TransactionType" AND t."localDate" BETWEEN $3 AND $4
      AND NOT EXISTS (SELECT 1 FROM "PlannedBillOccurrence" WHERE "transactionId" = t."id")
      AND NOT EXISTS (SELECT 1 FROM "PlannedIncomeOccurrence" WHERE "transactionId" = t."id")
      AND ($8::text IS NULL OR t."id" = $8)
    )
    SELECT * FROM candidates
    WHERE ($10::boolean IS NULL OR ("sameCategory", "sameSubcategory", "sameAmount", "localDate", "createdAt"::timestamp, "id")
      < ($10, $11::boolean, $12::boolean, $13::text, $14::timestamp, $15::text))
    ORDER BY "sameCategory" DESC, "sameSubcategory" DESC, "sameAmount" DESC, "localDate" DESC, "createdAt"::timestamp DESC, "id" DESC
    LIMIT $9`],
  createPlanBill: bills.create, createPlanIncome: income.create,
  updatePlanBill: bills.update, updatePlanIncome: income.update,
  activatePlanBill: bills.active, activatePlanIncome: income.active,
  deletePlanBill: bills.delete, deletePlanIncome: income.delete,
  handlePlanBill: bills.handle, handlePlanIncome: income.handle,
  skipPlanBill: bills.skip, skipPlanIncome: income.skip,
  undoPlanBill: bills.undo, undoPlanIncome: income.undo,
} as const;
