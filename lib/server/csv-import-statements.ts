import "server-only";

const now = "date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC')";

// Set-based primitives shared by the feasibility fixture and the mobile batch.
export const csvImportStatements = {
  startCsvDraft: ["INSERT", `
    INSERT INTO "MobileImportDraft" ("userId", "id", "sessionId", "expiresAt")
    VALUES ($1, $2::uuid, $3, clock_timestamp() + interval '30 minutes')
  `],
  deleteOwnedCsvDraft: ["DELETE", `
    DELETE FROM "MobileImportDraft" WHERE "userId" = $1 AND "sessionId" = $2 AND "id" = $3::uuid
  `],
  replaceCsvDraft: ["DELETE", `
    DELETE FROM "MobileImportDraft" WHERE "userId" = $1 AND ("id" <> $2::uuid OR "expiresAt" <= clock_timestamp())
  `],
  lockCsvDraft: ["SELECT", `
    SELECT "revision" FROM "MobileImportDraft" WHERE "userId" = $1
      AND "id" = $2::uuid AND "sessionId" = $3 AND "expiresAt" > clock_timestamp() FOR UPDATE
  `],
  advanceCsvDraft: ["UPDATE", `
    UPDATE "MobileImportDraft" SET "revision" = "revision" + 1 WHERE "userId" = $1 AND "id" = $2::uuid
  `],
  deleteExpiredCsvDrafts: ["DELETE", `
    DELETE FROM "MobileImportDraft" WHERE "userId" IN (
      SELECT "userId" FROM "MobileImportDraft" WHERE "expiresAt" <= clock_timestamp()
      ORDER BY "expiresAt" LIMIT 8 FOR UPDATE SKIP LOCKED
    )
  `],
  writeCsvChunk: ["INSERT", `
    INSERT INTO "MobileImportChunk" ("userId", "draftId", "kind", "position", "content")
    VALUES ($1, $2::uuid, $3, $4::int, $5) ON CONFLICT DO NOTHING
  `],
  clearCsvDecisions: ["DELETE", `
    DELETE FROM "MobileImportChunk" WHERE "userId" = $1 AND "draftId" = $2::uuid AND "kind" = 'decisions'
  `],
  compareCsvChunk: ["SELECT", `
    SELECT "position" FROM "MobileImportChunk" WHERE "userId" = $1 AND "draftId" = $2::uuid
      AND "kind" = $3 AND "position" = $4::int AND "content" = $5
  `],
  listCsvChunks: ["SELECT", `
    SELECT "position", "content" FROM "MobileImportChunk" WHERE "userId" = $1 AND "draftId" = $2::uuid
      AND "kind" = $3 ORDER BY "position"
  `],
  readCsvClassifications: ["SELECT", `
    SELECT c."id", c."name", c."type", c."isArchived",
      coalesce((SELECT jsonb_agg(jsonb_build_object('id', t."id", 'name', t."name") ORDER BY t."id")
        FROM "Tag" t WHERE t."categoryId" = c."id"), '[]'::jsonb) AS subcategories
    FROM "Category" c WHERE c."userId" = $1 ORDER BY c."type", c."name", c."id"
  `],
  readCsvOutcome: ["SELECT", `
    SELECT "requestDigest", "importedCount", "skippedDuplicateCount", "createdCategoryCount", "createdSubcategoryCount", "importedMonth"
    FROM "MobileImportOutcome" WHERE "userId" = $1 AND "key" = $2::uuid
  `],
  insertCsvOutcome: ["INSERT", `
    INSERT INTO "MobileImportOutcome" ("userId", "key", "requestDigest", "importedCount", "skippedDuplicateCount",
      "createdCategoryCount", "createdSubcategoryCount", "importedMonth")
    VALUES ($1, $2::uuid, $3, $4::int, $5::int, $6::int, $7::int, $8)
  `],
  insertCsvCategories: ["INSERT", `
    INSERT INTO "Category" ("userId", "id", "type", "name", "updatedAt")
    SELECT $1, id, type::"TransactionType", name, ${now}
    FROM jsonb_to_recordset($2::jsonb) AS data(id text, type text, name text)
  `],
  insertCsvSubcategories: ["INSERT", `
    INSERT INTO "Tag" ("id", "categoryId", "name", "updatedAt")
    SELECT data.id, data."categoryId", data.name, ${now}
    FROM jsonb_to_recordset($2::jsonb) AS data(id text, "categoryId" text, name text)
    JOIN "Category" c ON c."id" = data."categoryId" AND c."userId" = $1
  `],
  insertCsvTransactions: ["SELECT", `
    WITH input AS MATERIALIZED (
      SELECT data.*, json_build_array(type, "localDate", amount, "categoryId", coalesce("tagId", ''),
        coalesce(source, ''), coalesce(note, ''))::text COLLATE "C" AS duplicate_key
      FROM jsonb_to_recordset($2::jsonb) AS data(id text, "rowNumber" integer, type text, amount text,
        "localDate" text, "categoryId" text, "tagId" text, source text, note text)
    ), recent AS (
      SELECT json_build_array(t."type"::text, t."localDate", t."amount"::text, t."categoryId", coalesce(t."tagId", ''),
        coalesce(t."source", ''), coalesce(t."note", ''))::text COLLATE "C" AS duplicate_key
      FROM "Transaction" t JOIN (SELECT DISTINCT "localDate" FROM input) d ON d."localDate" = t."localDate"
      WHERE t."userId" = $1 AND t."createdAt" >= $3::timestamp
    ), existing AS (
      SELECT recent.duplicate_key, count(*) AS occurrences FROM recent
      GROUP BY recent.duplicate_key
    ), possible_duplicates AS (
      SELECT n.id, e.occurrences, row_number() OVER (PARTITION BY n.duplicate_key ORDER BY n."rowNumber", n.id) AS occurrence
      FROM existing e JOIN input n ON n.duplicate_key = e.duplicate_key
    ), skipped AS MATERIALIZED (
      SELECT id FROM possible_duplicates WHERE occurrence <= occurrences
    ), inserted AS (
      INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "tagId", "source", "note", "createdAt", "updatedAt")
      SELECT n.id, $1, n.type::"TransactionType", n.amount::numeric(14,2), n."localDate", n."categoryId", n."tagId",
        n.source, n.note, ${now}, ${now}
      FROM input n LEFT JOIN skipped ON skipped.id = n.id
      JOIN "Category" c ON c."id" = n."categoryId" AND c."userId" = $1 AND c."type" = n.type::"TransactionType"
      LEFT JOIN "Tag" s ON s."id" = n."tagId" AND s."categoryId" = c."id"
      WHERE skipped.id IS NULL AND (n."tagId" IS NULL OR s."id" IS NOT NULL)
      ORDER BY n."rowNumber", n.id
      RETURNING "localDate"
    )
    SELECT count(*)::int AS "importedCount", max(left("localDate", 7)) AS "importedMonth",
      (SELECT count(*)::int FROM skipped) AS "skippedDuplicateCount" FROM inserted
  `],
} as const;
