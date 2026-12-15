import "server-only";
import { occurrenceFingerprint, planFingerprint, planCandidateFingerprint } from "./planning-statements";

// Each Dashboard read uses one PostgreSQL statement snapshot, including its
// related records. Keep numeric values as text when building JSON in SQL.
function plannedRows(kind: "Bill" | "Income", day: string, date: string) {
  const plan = `Planned${kind}`;
  const relation = `planned${kind}Id`;
  return `SELECT p."id", p."name", p."amount"::text, p."${day}", p."isActive",
    ${planFingerprint(day)} AS "fingerprint", ${occurrenceFingerprint(date)} AS "occurrenceFingerprint",
    c."id" AS "categoryId", s."id" AS "subcategoryId",
    jsonb_build_object('name', c."name", 'isArchived', c."isArchived") AS "category",
    CASE WHEN s."id" IS NOT NULL THEN jsonb_build_object('id', s."id", 'name', s."name") END AS "subcategory",
    CASE WHEN o."id" IS NOT NULL THEN jsonb_build_object(
      'id', o."id", 'status', o."status", '${date}', o."${date}",
      'paymentSource', o."paymentSource", 'transactionId', t."id", 'transactionAmount', t."amount"::text
    ) END AS "occurrence"
    FROM "${plan}" p
    JOIN "Category" c ON c."id" = p."categoryId" AND c."userId" = $1
    LEFT JOIN "Tag" s ON s."id" = p."tagId" AND s."categoryId" = c."id"
    LEFT JOIN "${plan}Occurrence" o
      ON o."${relation}" = p."id" AND o."month" = $2 AND o."userId" = $1
      AND (o."transactionId" IS NULL OR EXISTS (
        SELECT 1 FROM "Transaction" owner WHERE owner."id" = o."transactionId" AND owner."userId" = $1
      ))
    LEFT JOIN "Transaction" t ON t."id" = o."transactionId" AND t."userId" = $1
    WHERE p."userId" = $1 AND p."isActive"`;
}

export const dashboardStatements = {
  dashboardMonthSnapshot: ["SELECT", `
    WITH monthly AS (
      SELECT t."id", t."localDate", t."createdAt", t."type", ${planCandidateFingerprint} AS "fingerprint", t."amount"::text, t."source", t."note",
        COALESCE(c."id", '') AS "categoryId", s."id" AS "subcategoryId",
        jsonb_build_object('name', COALESCE(c."name", 'Unavailable category'), 'type', t."type") AS "category",
        CASE WHEN s."id" IS NOT NULL THEN jsonb_build_object('name', s."name") END AS "subcategory",
        (t."tagId" IS NOT NULL AND s."id" IS NULL) AS "subcategoryUnavailable",
        (c."id" IS NOT NULL) AS "classificationAvailable"
      FROM "Transaction" t
      LEFT JOIN "Category" c ON c."id" = t."categoryId" AND c."userId" = $1
      LEFT JOIN "Tag" s ON s."id" = t."tagId" AND s."categoryId" = c."id"
      WHERE t."userId" = $1 AND t."localDate" BETWEEN $3 AND $4
    ), actuals AS (
      SELECT "type", "localDate", "categoryId", "subcategoryId", "category", "subcategory", "subcategoryUnavailable",
        SUM("amount"::numeric)::text AS "amount"
      FROM monthly
      GROUP BY "type", "localDate", "categoryId", "subcategoryId", "category", "subcategory", "subcategoryUnavailable"
    ), historical AS (
      SELECT 'EXPENSE' AS "type", t."localDate", COALESCE(c."id", '') AS "categoryId", SUM(t."amount")::text AS "amount"
      FROM "Transaction" t
      LEFT JOIN "Category" c ON c."id" = t."categoryId" AND c."userId" = $1
      WHERE t."userId" = $1 AND t."type" = 'EXPENSE' AND t."localDate" >= $5 AND t."localDate" < $3
      GROUP BY t."localDate", c."id"
    ), recent AS (
      SELECT * FROM monthly WHERE "classificationAvailable"
      ORDER BY "localDate" DESC, "createdAt" DESC, "id" DESC LIMIT 5
    ), candidates AS (
      SELECT m.* FROM monthly m
      WHERE $6::boolean AND m."classificationAvailable"
        AND NOT EXISTS (
          SELECT 1 FROM "PlannedBillOccurrence" o JOIN "PlannedBill" p ON p."id" = o."plannedBillId" AND p."userId" = $1
          WHERE o."transactionId" = m."id" AND o."userId" = $1 AND m."type" = 'EXPENSE'
        )
        AND NOT EXISTS (
          SELECT 1 FROM "PlannedIncomeOccurrence" o JOIN "PlannedIncome" p ON p."id" = o."plannedIncomeId" AND p."userId" = $1
          WHERE o."transactionId" = m."id" AND o."userId" = $1 AND m."type" = 'INCOME'
        )
    ), bills AS (${plannedRows("Bill", "dueDayOfMonth", "paidAtLocalDate")}),
      incomes AS (${plannedRows("Income", "expectedDayOfMonth", "receivedAtLocalDate")})
    SELECT
      COALESCE((SELECT jsonb_agg(a) FROM actuals a), '[]'::jsonb) AS "actuals",
      COALESCE((SELECT jsonb_agg(h) FROM historical h), '[]'::jsonb) AS "historical",
      COALESCE((SELECT jsonb_agg(r ORDER BY r."localDate" DESC, r."createdAt" DESC, r."id" DESC) FROM recent r), '[]'::jsonb) AS "recent",
      COALESCE((SELECT jsonb_agg(c) FROM candidates c), '[]'::jsonb) AS "candidates",
      COALESCE((SELECT jsonb_agg(b ORDER BY b."dueDayOfMonth", b."name") FROM bills b), '[]'::jsonb) AS "bills",
      COALESCE((SELECT jsonb_agg(i ORDER BY i."expectedDayOfMonth", i."name") FROM incomes i), '[]'::jsonb) AS "incomes",
      (SELECT to_char(max("createdAt"), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
       FROM "Transaction" WHERE "userId" = $1) AS "latestTransactionAt"
  `],
  dashboardBalanceSnapshot: ["SELECT", `
    SELECT substring("localDate", 1, 7) AS "month", "type"::text, SUM("amount")::text AS "amount"
    FROM "Transaction" WHERE "userId" = $1 AND "localDate" < $2
    GROUP BY substring("localDate", 1, 7), "type"
    UNION ALL
    SELECT "effectiveMonth" AS "month", 'ADJUSTMENT', SUM("amount")::text
    FROM "BalanceAdjustment" WHERE "userId" = $1 AND "effectiveMonth" < substring($2::text, 1, 7)
    GROUP BY "effectiveMonth"
  `],
} as const;
