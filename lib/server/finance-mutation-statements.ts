import "server-only";
import { planningStatements } from "./planning-statements";

const now = "date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC')";
const nextRevision = `GREATEST(${now}, "updatedAt" + interval '1 millisecond')`;
const utcTimestampFormat = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
const adjustmentFields = `"id", "amount"::text, "effectiveMonth", "note",
  to_char("createdAt", ${utcTimestampFormat}) AS "createdAt",
  to_char("updatedAt", ${utcTimestampFormat}) AS "updatedAt"`;
const transactionDetails = `
  SELECT t."id", t."type", t."amount"::text, t."localDate", to_char(t."updatedAt", ${utcTimestampFormat}) AS "updatedAt",
    t."categoryId", t."tagId" AS "subcategoryId", t."source", t."note",
    c."name" AS "categoryName", c."type" AS "categoryType", c."isArchived" AS "categoryArchived",
    s."name" AS "subcategoryName",
    bill."id" AS "billOccurrenceId", bill."month" AS "billMonth", b."name" AS "billName",
    bill."paymentSource" AS "billPaymentSource",
    income."id" AS "incomeOccurrenceId", income."month" AS "incomeMonth", i."name" AS "incomeName",
    income."paymentSource" AS "incomePaymentSource"
  FROM "Transaction" t
  JOIN "Category" c ON c."id" = t."categoryId" AND c."userId" = t."userId"
  LEFT JOIN "Tag" s ON s."id" = t."tagId" AND s."categoryId" = c."id"
  LEFT JOIN "PlannedBillOccurrence" bill ON bill."transactionId" = t."id" AND bill."userId" = t."userId"
  LEFT JOIN "PlannedBill" b ON b."id" = bill."plannedBillId" AND b."userId" = t."userId"
  LEFT JOIN "PlannedIncomeOccurrence" income ON income."transactionId" = t."id" AND income."userId" = t."userId"
  LEFT JOIN "PlannedIncome" i ON i."id" = income."plannedIncomeId" AND i."userId" = t."userId"
  WHERE t."userId" = $1`;
const ownedTransactionDetail = `${transactionDetails} AND t."id" = $2`;

export const webTransactionListStatement = `${transactionDetails}
  AND t."localDate" >= $2 AND (t."localDate" < $3::text OR t."localDate" <= $4::text)
  AND ($5::"TransactionType" IS NULL OR t."type" = $5)
  AND ($6::text IS NULL OR t."categoryId" = $6)
  AND ($7::text IS NULL OR t."tagId" = $7)
  ORDER BY t."localDate" DESC, t."createdAt" DESC`;

// Only fixed statements enter either transport. Each caller supplies separate parameters.
export const financeMutationStatements = {
  ...planningStatements,
  listBalanceAdjustments: ["SELECT", `
    SELECT ${adjustmentFields} FROM "BalanceAdjustment"
    WHERE "userId" = $1 ORDER BY "effectiveMonth" DESC, "createdAt" DESC, "id" DESC
  `],
  lockBalanceAdjustment: ["SELECT", `
    SELECT ${adjustmentFields} FROM "BalanceAdjustment" WHERE "userId" = $1 AND "id" = $2 FOR UPDATE
  `],
  readBalanceAdjustmentClock: ["SELECT", `
    SELECT "timeZone", clock_timestamp() AS "now" FROM "User" WHERE "id" = $1
  `],
  insertBalanceAdjustment: ["INSERT", `
    INSERT INTO "BalanceAdjustment" ("userId", "id", "amount", "effectiveMonth", "note", "createdAt", "updatedAt")
    VALUES ($1, $2, $3::numeric, $4, $5, ${now}, ${now}) RETURNING "id"
  `],
  updateBalanceAdjustment: ["UPDATE", `
    UPDATE "BalanceAdjustment" SET "amount" = $3::numeric, "effectiveMonth" = $4, "note" = $5, "updatedAt" = ${nextRevision}
    WHERE "userId" = $1 AND "id" = $2 RETURNING "id"
  `],
  deleteBalanceAdjustment: ["DELETE", `
    DELETE FROM "BalanceAdjustment" WHERE "userId" = $1 AND "id" = $2 RETURNING "id"
  `],
  lockFinanceWrites: ["SELECT", `
    SELECT 1 FROM pg_catalog.pg_advisory_xact_lock(1128480085, pg_catalog.hashtext($1))
  `],
  lockOwnedCategoryType: ["SELECT", `
    SELECT "type", "isArchived" FROM "Category" WHERE "userId" = $1 AND "id" = $2 FOR SHARE
  `],
  lockOwnedSubcategory: ["SELECT", `
    SELECT t."id" FROM "Tag" t JOIN "Category" c ON t."categoryId" = c."id"
    WHERE c."userId" = $1 AND c."id" = $2 AND t."id" = $3 FOR SHARE OF t
  `],
  readOwnedTransactionDetail: ["SELECT", ownedTransactionDetail],
  lockOwnedTransactionDetail: ["SELECT", `${ownedTransactionDetail} FOR UPDATE OF t`],
  insertFinancialTransaction: ["INSERT", `
    INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "tagId", "source", "note", "createdAt", "updatedAt")
    VALUES ($1, $2, $3::"TransactionType", $4::numeric, $5, $6, $7, $8, $9, ${now}, ${now})
    RETURNING "id"
  `],
  updateOwnedTransaction: ["UPDATE", `
    UPDATE "Transaction"
    SET "type" = $3::"TransactionType", "amount" = $4::numeric, "localDate" = $5, "categoryId" = $6,
        "tagId" = $7, "source" = $8, "note" = $9, "updatedAt" = ${nextRevision}
    WHERE "id" = $1 AND "userId" = $2 RETURNING "id"
  `],
  deleteOwnedTransaction: ["DELETE", `
    DELETE FROM "Transaction" WHERE "id" = $1 AND "userId" = $2 RETURNING "id"
  `],
  readOwnedCategoryDetail: ["SELECT", `
    SELECT c."id", c."name", c."type", c."isArchived", to_char(c."updatedAt", ${utcTimestampFormat}) AS "updatedAt",
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', t."id", 'name', t."name",
          'updatedAt', to_char(t."updatedAt", ${utcTimestampFormat})) ORDER BY t."id")
        FROM "Tag" t WHERE t."categoryId" = c."id"
      ), '[]'::jsonb) AS "subcategories"
    FROM "Category" c WHERE c."userId" = $1 AND c."id" = $2
  `],
  readOwnedCategoryNames: ["SELECT", `
    SELECT "id", "name" FROM "Category" WHERE "userId" = $1 AND "type" = $2::"TransactionType"
  `],
  readOwnedSubcategoryParent: ["SELECT", `
    SELECT t."categoryId" FROM "Tag" t JOIN "Category" c ON c."id" = t."categoryId"
    WHERE c."userId" = $1 AND t."id" = $2
  `],
  insertOwnedCategory: ["INSERT", `
    INSERT INTO "Category" ("id", "userId", "name", "type", "updatedAt")
    VALUES ($1, $2, $3, $4::"TransactionType", ${now}) RETURNING "id"
  `],
  renameOwnedCategory: ["UPDATE", `
    UPDATE "Category" SET "name" = $3, "updatedAt" = ${nextRevision}
    WHERE "id" = $1 AND "userId" = $2 RETURNING "id"
  `],
  setOwnedCategoryArchived: ["UPDATE", `
    UPDATE "Category" SET "isArchived" = $3::text::boolean, "updatedAt" = ${nextRevision}
    WHERE "id" = $1 AND "userId" = $2 RETURNING "id"
  `],
  insertOwnedSubcategories: ["INSERT", `
    INSERT INTO "Tag" ("id", "categoryId", "name", "updatedAt")
    SELECT edit."id", c."id", edit."name", ${now}
    FROM "Category" c CROSS JOIN jsonb_to_recordset($3::jsonb) AS edit("id" text, "name" text)
    WHERE c."id" = $1 AND c."userId" = $2 RETURNING "id"
  `],
  renameOwnedSubcategories: ["UPDATE", `
    UPDATE "Tag" t SET "name" = edit."name",
      "updatedAt" = GREATEST(${now}, t."updatedAt" + interval '1 millisecond')
    FROM "Category" c, jsonb_to_recordset($3::jsonb) AS edit("id" text, "name" text)
    WHERE t."categoryId" = c."id" AND c."id" = $1 AND c."userId" = $2 AND t."id" = edit."id"
    RETURNING t."id"
  `],
  deleteOwnedSubcategories: ["DELETE", `
    DELETE FROM "Tag" t USING "Category" c
    WHERE t."categoryId" = c."id" AND c."id" = $1 AND c."userId" = $2 AND t."id" = ANY($3::text[])
    RETURNING t."id"
  `],
} as const;
