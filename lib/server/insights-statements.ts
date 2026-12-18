import "server-only";

// Every builder uses the transaction month, type and category only. Group the
// full population when all cent sums fit the builders' Decimal precision.
export const insightsStatements = {
  insightsSnapshot: ["SELECT", `
    WITH expense_categories AS MATERIALIZED (
      SELECT "id", "name", "isArchived", "createdAt" AT TIME ZONE 'UTC' AS "createdAt"
      FROM "Category" WHERE "userId" = $1 AND "type" = 'EXPENSE'
    ), bounded AS MATERIALIZED (
      SELECT left(t."localDate", 7) AS "month", t."type", COALESCE(c."id", '') AS "categoryId", t."amount"
      FROM "Transaction" t
      LEFT JOIN expense_categories c ON t."type" = 'EXPENSE' AND c."id" = t."categoryId"
      WHERE t."userId" = $1 AND t."localDate" BETWEEN $2 AND $3
    ), grouped AS MATERIALIZED (
      SELECT "month", "type", "categoryId", sum("amount") AS "amount"
      FROM bounded GROUP BY 1, 2, 3
    ), precision AS (
      SELECT COALESCE(sum(abs("amount")) < 1000000000000000000::numeric, true) AS "canGroup" FROM grouped
    ), actuals AS (
      SELECT "month", "type", "categoryId", "amount"::text FROM grouped, precision WHERE "canGroup"
      UNION ALL
      SELECT "month", "type", "categoryId", "amount"::text FROM bounded, precision WHERE NOT "canGroup"
    )
    SELECT (
      SELECT "localDate" FROM "Transaction" WHERE "userId" = $1 AND "localDate" <= $3
      ORDER BY "localDate" LIMIT 1
    ) AS "firstActivityDate",
    (SELECT COALESCE(jsonb_agg(c ORDER BY c."isArchived", c."name"), '[]'::jsonb) FROM expense_categories c) AS "categories",
    (SELECT COALESCE(jsonb_agg(a), '[]'::jsonb) FROM actuals a) AS "actuals"
  `],
} as const;
