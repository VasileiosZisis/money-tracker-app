import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { optionalMobileRow, requireSingleMobileWrite } from "@/lib/auth/mobile/lifecycle-store";
import type { MobileTransaction } from "@/lib/auth/mobile/mobile-transaction";
import { normalizeImportedClassificationName } from "@/lib/categories/name-normalization";
import { buildCategoryLookupKey, buildSubcategoryLookupKey, collectRequiredCategoryResolutions } from "@/lib/import/classifications";
import { buildImportPreview, type ImportPreviewRowError } from "@/lib/import/preview";
import { importPreviewFieldNames, isCsvImportFile, type ImportColumnMapping } from "@/lib/import/shared";
import { confirmImportSchema, type ImportPreviewRow } from "@/lib/validators/import";
import { isPostgresText } from "@/lib/validators/postgres-text";
import { mobileTransactionInputSchema } from "@/lib/validators/transaction";
import { csvClassifications, lockCsvDraft, readCsvDraft, type CsvClassification, type CsvIdentity } from "./csv-import-draft";
import { financialRecordId } from "./finance-mutation-store";
import { readMobileFinanceWithAccount } from "./mobile-transaction-create";

export type CsvPreviewInput = { draftId: string; fileName: string; mimeType: string; mapping: ImportColumnMapping };
export type CsvReviewInput = CsvPreviewInput & { previewAt: string; previewToken: string };
export type CsvConfirmInput = CsvReviewInput & { reviewToken: string };
type AvailableDraft = Extract<Awaited<ReturnType<typeof readCsvDraft>>, { status: "ready" }>;
type BatchCounts = { importedCount: number; skippedDuplicateCount: number; importedMonth: string | null };
type CsvBatchOutcome = BatchCounts & { createdCategoryCount: number; createdSubcategoryCount: number };
type OutcomeRow = CsvBatchOutcome & { requestDigest: Uint8Array | null };
const failed = { status: "invalid" as const };
const stale = { status: "stale" as const };
const conflict = { status: "conflict" as const };
const decoder = new TextDecoder("utf-8", { fatal: true });

function seal(domain: string, values: readonly unknown[]) {
  if (!process.env.NEXTAUTH_SECRET) throw new Error("Unavailable CSV review signing key");
  return createHmac("sha256", process.env.NEXTAUTH_SECRET).update(JSON.stringify([domain, ...values])).digest("hex");
}

function equalToken(expected: string, received: string) {
  return /^[\da-f]{64}$/.test(received) && timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(received, "hex"));
}

function validateNativeRow(row: ImportPreviewRow) {
  const errors: ImportPreviewRowError[] = [];
  if (row.amount.gt("999999999999.99")) errors.push({ field: "amount", message: "Amount must be at most 999999999999.99." });
  for (const field of ["category", "subcategory", "source", "note"] as const) {
    if (row[field] && !isPostgresText(row[field])) errors.push({ field, message: "This field contains unsupported characters." });
  }
  return errors;
}

function previewSeal(auth: CsvIdentity, input: CsvPreviewInput, draft: AvailableDraft, previewAt: string) {
  const { identity } = auth;
  const fileDigest = createHash("sha256").update(draft.file).digest("hex");
  const mapping = importPreviewFieldNames.map((field) => input.mapping[field] ?? null);
  return seal("mobile:csv-preview:1", [identity.userId, identity.sessionId, input.draftId, input.fileName, input.mimeType,
    draft.timeZone, draft.version, previewAt, fileDigest, mapping]);
}

function buildPreview(input: CsvPreviewInput, draft: AvailableDraft) {
  if (!isCsvImportFile(input.fileName, input.mimeType)) {
    throw new Error("Choose a CSV file.");
  }
  return buildImportPreview({ fileName: input.fileName, csvText: decoder.decode(draft.file), categories: draft.categories,
    columnMapping: input.mapping, validateRow: validateNativeRow });
}

export async function previewCsvImport(auth: CsvIdentity, input: CsvPreviewInput) {
  const draft = await readCsvDraft(auth, input.draftId, false);
  if (draft.status !== "ready") return draft;
  try {
    const preview = buildPreview(input, draft);
    const previewAt = new Date().toISOString();
    // Keep storage and the undo boundary private. Only send the fields used for review.
    const { rows, summary, categoryOptions, categoriesToResolve, detectedColumns, appliedColumnMapping, missingRequiredFields } = preview;
    return { status: "preview" as const, data: { previewAt, previewToken: previewSeal(auth, input, draft, previewAt), summary,
      categoryOptions: categoryOptions.map(({ id, type, name, isArchived }) => ({ id, type, name, isArchived })),
      categoriesToResolve: categoriesToResolve.map(({ type, sourceName, rowNumbers }, index) => ({
        key: String(index), type, sourceName: sourceName.length > 256 ? `${sourceName.slice(0, 200)}…${sourceName.slice(-55)}` : sourceName,
        canCreateFromSource: sourceName.length <= 50, rowNumbers,
      })), detectedColumns, appliedColumnMapping, missingRequiredFields,
      rows: rows.map(({ rowNumber, raw, errors, status, resolvedCategoryName, resolvedCategoryIsArchived }) => ({ rowNumber,
        raw: Object.fromEntries(importPreviewFieldNames.map((field) => [field, raw[field].slice(0, 500)])),
        errors, status, resolvedCategoryName, resolvedCategoryIsArchived })),
    } };
  } catch (error) {
    // Only allow known parser-generated messages. Decoder or platform errors can include internal details.
    const message = error instanceof Error ? error.message : "";
    const safe = /^(Choose a CSV file\.|CSV |The CSV |This CSV shape |Import up to )/.test(message);
    return { ...failed, message: safe ? message : "Could not read the file as UTF-8 CSV." };
  }
}

function makePlan(preview: ReturnType<typeof buildPreview>, categories: CsvClassification[], input: CsvReviewInput, choices: Buffer) {
  const decisions: unknown = JSON.parse(decoder.decode(choices));
  const parsed = confirmImportSchema.safeParse({ previewGeneratedAt: input.previewAt, confirmationToken: input.previewToken,
    rows: preview.rowsForConfirmation, categoryResolutions: decisions });
  if (!parsed.success || preview.missingRequiredFields.length) return null;
  const required = collectRequiredCategoryResolutions(parsed.data.rows);
  const provided = new Map(parsed.data.categoryResolutions.map((choice) => {
    const index = Number(choice.key);
    const key = Number.isSafeInteger(index) && String(index) === choice.key ? preview.categoriesToResolve[index]?.key : undefined;
    return [key, choice] as const;
  }));
  if (provided.size !== required.size || provided.size !== parsed.data.categoryResolutions.length) return null;

  const byId = new Map(categories.map((category) => [category.id, category]));
  const byName = new Map(categories.map((category) => [buildCategoryLookupKey(category.type, category.name), category]));
  const tags = new Map(categories.flatMap((category) => category.subcategories.map((tag) =>
    [buildSubcategoryLookupKey(category.id, tag.name), tag.id] as const)));
  const resolutions = new Map<string, string>();
  const createdCategories: { id: string; type: CsvClassification["type"]; name: string }[] = [];
  const createdSubcategories: { id: string; categoryId: string; name: string; categoryName: string }[] = [];
  const normalizedChoices: unknown[] = [];
  for (const { key, type } of required.values()) {
    const choice = provided.get(key);
    if (!choice) return null;
    if (choice.action === "map") {
      const category = byId.get(choice.categoryId ?? "");
      if (!category || category.type !== type) return null;
      resolutions.set(key, category.id);
      normalizedChoices.push([key, "map", category.id]);
    } else {
      const name = normalizeImportedClassificationName(choice.createName ?? "");
      if (!name || !isPostgresText(name)) return null;
      const lookup = buildCategoryLookupKey(type, name);
      let category = byName.get(lookup);
      if (!category) {
        const created = { id: financialRecordId(), type, name };
        category = { ...created, subcategories: [], isArchived: false };
        byId.set(category.id, category);
        byName.set(lookup, category);
        createdCategories.push(created);
      }
      resolutions.set(key, category.id);
      normalizedChoices.push([key, "create", name]);
    }
  }

  const records = [];
  for (const row of parsed.data.rows) {
    const category = byId.get(row.resolvedCategoryId ?? resolutions.get(row.categoryResolutionKey ?? "") ?? "");
    if (!category || category.type !== row.type) return null;
    const { source, note, localDate, type, amount } = row;
    const transaction = mobileTransactionInputSchema.safeParse({ type, amount, localDate, categoryId: category.id, source, note });
    if (!transaction.success) return null;
    const id = financialRecordId();
    let tagId = null;
    if (row.subcategoryName) {
      const name = normalizeImportedClassificationName(row.subcategoryName);
      const lookup = buildSubcategoryLookupKey(category.id, name);
      tagId = tags.get(lookup);
      if (!tagId) {
        tagId = financialRecordId();
        tags.set(lookup, tagId);
        createdSubcategories.push({ id: tagId, categoryId: category.id, categoryName: category.name, name });
      }
    }
    records.push({ id, rowNumber: row.rowNumber, localDate, type, categoryId: category.id, tagId,
      amount: transaction.data.amount.toFixed(2), source: transaction.data.source ?? null, note: transaction.data.note ?? null });
  }
  return { records, createdCategories, createdSubcategories, normalizedChoices };
}

async function prepareReview(auth: CsvIdentity, input: CsvReviewInput) {
  const draft = await readCsvDraft(auth, input.draftId, true);
  if (draft.status !== "ready") return draft;
  if (!equalToken(previewSeal(auth, input, draft, input.previewAt), input.previewToken)) return stale;
  try {
    const plan = draft.choices && makePlan(buildPreview(input, draft), draft.categories, input, draft.choices);
    if (!plan) return failed;
    const reviewToken = seal("mobile:csv-review:1", [input.previewToken, plan.normalizedChoices]);
    return { status: "planned" as const, plan, reviewToken, version: draft.version, timeZone: draft.timeZone, revision: draft.revision };
  } catch { return failed; }
}

export async function reviewCsvImport(auth: CsvIdentity, input: CsvReviewInput) {
  const reviewed = await prepareReview(auth, input);
  if (reviewed.status !== "planned") return reviewed;
  return { status: "review" as const, data: { reviewToken: reviewed.reviewToken, rowCount: reviewed.plan.records.length,
    categories: reviewed.plan.createdCategories.map(({ name, type }) => ({ name, type })),
    subcategories: reviewed.plan.createdSubcategories.map(({ name, categoryName }) => ({ name, categoryName })),
  } };
}

function outcome(row: OutcomeRow): CsvBatchOutcome {
  const { importedCount, skippedDuplicateCount, createdCategoryCount, createdSubcategoryCount, importedMonth } = row;
  return { importedCount, skippedDuplicateCount, createdCategoryCount, createdSubcategoryCount, importedMonth };
}

function readOutcome(tx: MobileTransaction, userId: string, key: string) {
  return tx.query<OutcomeRow>("readCsvOutcome", [userId, key]).then(({ rows }) => optionalMobileRow(rows));
}

function lockCsvOperation(tx: MobileTransaction, userId: string, key: string) {
  const lock = createHash("sha256").update(JSON.stringify([userId, "csv.import", key])).digest().readBigInt64BE().toString();
  return tx.query("lockWriteKey", [lock]);
}

export async function confirmCsvImport(auth: CsvIdentity, key: string, input: CsvConfirmInput) {
  const { identity, accessDigest } = auth;
  const { userId, sessionId } = identity;
  const rawMapping = importPreviewFieldNames.map((field) => input.mapping[field] ?? null);
  const digest = createHash("sha256").update(JSON.stringify([input.draftId, input.fileName, input.mimeType, rawMapping,
    input.previewAt, input.previewToken, input.reviewToken])).digest();
  const replay = (receipt: OutcomeRow) => receipt.requestDigest && timingSafeEqual(receipt.requestDigest, digest)
    ? { status: "recorded" as const, data: outcome(receipt) } : conflict;

  const before = await readMobileFinanceWithAccount(identity, accessDigest, async (tx) => {
    // Reconciliation can still return a recorded outcome or close an unused key.
    if (process.env.MOBILE_CSV_CONFIRMATION_PAUSED === "true") return { status: "unavailable" as const };
    return { status: "read" as const, receipt: await readOutcome(tx, userId, key) };
  });
  if (before.status !== "read") return before;
  if (before.receipt) return replay(before.receipt);

  const review = await prepareReview(auth, input);
  return readMobileFinanceWithAccount(identity, accessDigest, async (tx, account) => {
    await lockCsvOperation(tx, userId, key);
    const existing = await readOutcome(tx, userId, key);
    if (existing) return replay(existing);
    if (review.status !== "planned") return review;
    if (!equalToken(review.reviewToken, input.reviewToken)) return stale;

    await tx.query("lockFinanceWrites", [userId]);
    const draft = await lockCsvDraft(tx, identity, input.draftId);
    if (!draft || draft.revision !== review.revision || account.timeZone !== review.timeZone ||
        (await csvClassifications(tx, userId)).version !== review.version) return stale;

    const { createdCategories, createdSubcategories, records } = review.plan;
    const createdCategoryCount = (await tx.query("insertCsvCategories", [userId, JSON.stringify(createdCategories)])).rowCount;
    const createdSubcategoryCount = (await tx.query("insertCsvSubcategories", [userId, JSON.stringify(createdSubcategories)])).rowCount;
    const counts = optionalMobileRow((await tx.query<BatchCounts>("insertCsvTransactions", [userId, JSON.stringify(records), input.previewAt])).rows);
    if (!counts || counts.importedCount + counts.skippedDuplicateCount !== records.length ||
        createdCategoryCount !== createdCategories.length || createdSubcategoryCount !== createdSubcategories.length) {
      throw new Error("Incomplete CSV import write");
    }
    const data = { ...counts, createdCategoryCount, createdSubcategoryCount };
    requireSingleMobileWrite(await tx.query("insertCsvOutcome", [userId, key, digest, counts.importedCount,
      counts.skippedDuplicateCount, createdCategoryCount, createdSubcategoryCount, counts.importedMonth]));
    requireSingleMobileWrite(await tx.query("deleteOwnedCsvDraft", [userId, sessionId, input.draftId]));
    return { status: "saved" as const, data };
  });
}

export function reconcileCsvImport(auth: CsvIdentity, key: string) {
  const { identity, accessDigest } = auth;
  return readMobileFinanceWithAccount(identity, accessDigest, async (tx) => {
    const { userId } = identity;
    await lockCsvOperation(tx, userId, key);
    const existing = await readOutcome(tx, userId, key);
    if (existing?.requestDigest) return { status: "recorded" as const, data: outcome(existing) };
    if (!existing) requireSingleMobileWrite(await tx.query("insertCsvOutcome", [userId, key, null, null, null, null, null, null]));
    return { status: "closed" as const };
  });
}
