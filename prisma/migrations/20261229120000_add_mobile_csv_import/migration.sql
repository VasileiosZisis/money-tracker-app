BEGIN;

-- Draft files must stay out of write-ahead logs and hosted point-in-time history.
CREATE UNLOGGED TABLE "MobileImportDraft" (
    "userId" TEXT NOT NULL,
    "id" UUID NOT NULL,
    "sessionId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "MobileImportDraft_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "MobileImportDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MobileImportDraft_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "MobileSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MobileImportDraft_userId_id_key" ON "MobileImportDraft"("userId", "id");
CREATE INDEX "MobileImportDraft_expiresAt_idx" ON "MobileImportDraft"("expiresAt");

CREATE UNLOGGED TABLE "MobileImportChunk" (
    "userId" TEXT NOT NULL,
    "draftId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    CONSTRAINT "MobileImportChunk_pkey" PRIMARY KEY ("userId", "draftId", "kind", "position"),
    CONSTRAINT "MobileImportChunk_draft_fkey" FOREIGN KEY ("userId", "draftId") REFERENCES "MobileImportDraft"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MobileImportChunk_bounds" CHECK (
        octet_length("content") BETWEEN 1 AND 1048576
        AND (("kind" = 'file' AND "position" BETWEEN 0 AND 31)
          OR ("kind" = 'decisions' AND "position" BETWEEN 0 AND 7))
    )
);

CREATE TABLE "MobileImportOutcome" (
    "userId" TEXT NOT NULL,
    "key" UUID NOT NULL,
    "requestDigest" BYTEA,
    "importedCount" INTEGER,
    "skippedDuplicateCount" INTEGER,
    "createdCategoryCount" INTEGER,
    "createdSubcategoryCount" INTEGER,
    "importedMonth" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MobileImportOutcome_pkey" PRIMARY KEY ("userId", "key"),
    CONSTRAINT "MobileImportOutcome_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MobileImportOutcome_result_valid" CHECK (
        ("requestDigest" IS NULL AND "importedCount" IS NULL AND "skippedDuplicateCount" IS NULL
         AND "createdCategoryCount" IS NULL AND "createdSubcategoryCount" IS NULL AND "importedMonth" IS NULL)
        OR (
            "requestDigest" IS NOT NULL AND octet_length("requestDigest") = 32
            AND "importedCount" IS NOT NULL AND "importedCount" BETWEEN 0 AND 10000
            AND "skippedDuplicateCount" IS NOT NULL AND "skippedDuplicateCount" BETWEEN 0 AND 10000
            AND "importedCount" + "skippedDuplicateCount" BETWEEN 1 AND 10000
            AND "createdCategoryCount" IS NOT NULL AND "createdCategoryCount" BETWEEN 0 AND 10000
            AND "createdSubcategoryCount" IS NOT NULL AND "createdSubcategoryCount" BETWEEN 0 AND 10000
            AND (("importedCount" = 0 AND "importedMonth" IS NULL)
              OR ("importedCount" > 0 AND "importedMonth" IS NOT NULL AND "importedMonth" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'))
        )
    )
);

CREATE FUNCTION cashcontour_delete_revoked_import_draft() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM "MobileImportDraft" WHERE "userId" = NEW."userId" AND "sessionId" = NEW."id";
    RETURN NEW;
END;
$$;
CREATE TRIGGER "MobileSession_deleteRevokedImportDraft" AFTER UPDATE OF "revokedAt" ON "MobileSession"
    FOR EACH ROW WHEN (OLD."revokedAt" IS NULL AND NEW."revokedAt" IS NOT NULL)
    EXECUTE FUNCTION cashcontour_delete_revoked_import_draft();

CREATE FUNCTION cashcontour_delete_incomplete_import_draft() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM "MobileImportDraft" WHERE "userId" = NEW."id";
    RETURN NEW;
END;
$$;
CREATE TRIGGER "User_deleteIncompleteImportDraft" AFTER UPDATE OF "hasCompletedSetup", "timeZone" ON "User"
    FOR EACH ROW WHEN ((NOT NEW."hasCompletedSetup" OR NEW."timeZone" IS NULL)
        AND (NEW."hasCompletedSetup" IS DISTINCT FROM OLD."hasCompletedSetup" OR NEW."timeZone" IS DISTINCT FROM OLD."timeZone"))
    EXECUTE FUNCTION cashcontour_delete_incomplete_import_draft();

COMMIT;
