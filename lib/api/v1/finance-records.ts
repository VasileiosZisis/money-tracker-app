import "server-only";

import {
  archiveCategoryRecord, createCategoryRecord, duplicateSubcategory, patchCategoryRecord, readOwnedCategoryDetail,
} from "@/lib/server/category-records";
import { readMobileFinanceRecord, reconcileMobileMutation, runMobileFinanceWrite } from "@/lib/server/mobile-transaction-create";
import { revalidateCategoryPaths } from "@/lib/server/revalidate-category-paths";
import { revalidateInsightsAfterReceipt, revalidateTransactionPaths } from "@/lib/server/revalidate-transaction-paths";
import { deleteTransactionRecord, normalizedTransactionValues, readOwnedTransactionDetail, saveTransactionRecord } from "@/lib/server/transaction-records";
import {
  categoryPatchRequest, categoryRecordIdSchema, changeCategoryLifecycleRequest, createCategoryRequest,
  deleteTransactionRequest, editTransactionRequest, ownedRecordIdSchema, reconcileFinanceRequest,
  type FinanceWriteOperation,
} from "@/lib/validators/mobile-finance";
import { apiData, apiError } from "./http";
import { requireMobileBearer } from "./mobile-bearer";
import { financeWriteRequest } from "./transaction-create";

type Params = { params: Promise<{ id: string }> };
type WriteResult =
  | { status: "created" | "replayed"; id: string }
  | { status: "invalid_credential" | "setup_required" | "database_unavailable" | "conflict" | "missing" | "stale" }
  | { status: "invalid_classification"; error: { field: string; message: string } }
  | { status: "duplicate"; message: string };

function failure(requestId: string, status: "invalid_credential" | "setup_required" | "database_unavailable" | "missing") {
  if (status === "invalid_credential") return apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true });
  if (status === "setup_required") return apiError(requestId, "SETUP_REQUIRED");
  if (status === "missing") return apiError(requestId, "RECORD_NOT_FOUND");
  return apiError(requestId, "TEMPORARILY_UNAVAILABLE");
}

function writeResponse(requestId: string, result: WriteResult, operation: FinanceWriteOperation, status = 200) {
  switch (result.status) {
    case "created":
    case "replayed":
      try {
        if (operation.startsWith("category.")) revalidateCategoryPaths();
        else revalidateTransactionPaths(true);
      } catch {
        // Revalidation must not hide an already committed result.
      }
      return apiData(requestId, { id: result.id }, status);
    case "stale": return apiError(requestId, "STALE_RECORD");
    case "conflict": return apiError(requestId, "IDEMPOTENCY_CONFLICT");
    case "duplicate":
      return apiError(requestId, "VALIDATION_FAILED", {
        fieldErrors: { [result.message === duplicateSubcategory ? "subcategoryNames" : "name"]: [result.message] },
      });
    case "invalid_classification":
      return apiError(requestId, "VALIDATION_FAILED", { fieldErrors: { [result.error.field]: [result.error.message] } });
    default: return failure(requestId, result.status);
  }
}

export function readFinanceRecord(kind: "transaction" | "category") {
  return async (request: Request, context: Params) => {
    const auth = await requireMobileBearer(request);
    if (auth.status === "rejected") return auth.response;
    const { requestId, identity, accessDigest } = auth;
    try {
      const { id } = await context.params;
      if (request.body !== null || new URL(request.url).search || !ownedRecordIdSchema.safeParse(id).success) {
        return apiError(requestId, "INVALID_REQUEST");
      }
      const result = await readMobileFinanceRecord(identity, accessDigest, async (tx) => {
        const detail = kind === "transaction"
          ? await readOwnedTransactionDetail(tx, identity.userId, id)
          : await readOwnedCategoryDetail(tx, identity.userId, id);
        return detail ? { status: "read" as const, detail } : { status: "missing" as const };
      });
      return result.status === "read" ? apiData(requestId, result.detail) : failure(requestId, result.status);
    } catch {
      return apiError(requestId, "TEMPORARILY_UNAVAILABLE");
    }
  };
}

export function transactionEdit(request: Request, context: Params) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const { id } = await context.params;
    if (!ownedRecordIdSchema.safeParse(id).success) return apiError(requestId, "INVALID_REQUEST");
    const parsed = editTransactionRequest.safeParse(body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const { path, message } of parsed.error.issues) {
        const field = path[0] === "transaction" ? path[1] : path[0];
        if (typeof field === "string") (fieldErrors[field] ??= []).push(message);
      }
      return apiError(requestId, "VALIDATION_FAILED", { fieldErrors });
    }
    const { revision, transaction } = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, "transaction.update", key,
      [id, revision, ...normalizedTransactionValues(transaction)],
      (tx) => saveTransactionRecord(tx, identity.userId, transaction, { id, revision }));
    return writeResponse(requestId, result, "transaction.update");
  });
}

export function transactionDelete(request: Request, context: Params) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const { id } = await context.params;
    const parsed = deleteTransactionRequest.safeParse(body);
    if (!ownedRecordIdSchema.safeParse(id).success || !parsed.success) return apiError(requestId, "INVALID_REQUEST");
    const { revision } = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, "transaction.delete", key, [id, revision],
      (tx) => deleteTransactionRecord(tx, identity.userId, id, revision));
    return writeResponse(requestId, result, "transaction.delete");
  });
}

export function categoryCreate(request: Request) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const parsed = createCategoryRequest.safeParse(body);
    if (!parsed.success) return apiError(requestId, "VALIDATION_FAILED", { fieldErrors: parsed.error.flatten().fieldErrors });
    const { name, type, subcategoryNames } = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, "category.create", key,
      [name, type, (subcategoryNames ?? []).toSorted()], (tx) => createCategoryRecord(tx, identity.userId, parsed.data));
    return writeResponse(requestId, result, "category.create", 201);
  });
}

export function categoryEdit(request: Request, context: Params) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const { id } = await context.params;
    if (!categoryRecordIdSchema.safeParse(id).success) return apiError(requestId, "INVALID_REQUEST");
    const parsed = categoryPatchRequest.safeParse(body);
    if (!parsed.success) return apiError(requestId, "VALIDATION_FAILED", { fieldErrors: parsed.error.flatten().fieldErrors });
    const { revision, name, renamed, added, removed } = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, "category.update", key, [
      id, revision, name ?? null, renamed.map(({ id, name }) => [id, name]).toSorted(), added.toSorted(), removed.toSorted(),
    ], (tx) => patchCategoryRecord(tx, identity.userId, id, parsed.data));
    return writeResponse(requestId, result, "category.update");
  });
}

export function categoryLifecycle(request: Request, context: Params) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const { id } = await context.params;
    const parsed = changeCategoryLifecycleRequest.safeParse(body);
    if (!categoryRecordIdSchema.safeParse(id).success || !parsed.success) return apiError(requestId, "INVALID_REQUEST");
    const { revision, archived } = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, "category.lifecycle", key, [id, revision, archived],
      (tx) => archiveCategoryRecord(tx, identity.userId, id, archived, revision));
    return writeResponse(requestId, result, "category.lifecycle");
  });
}

export function financeReconcile(request: Request) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const parsed = reconcileFinanceRequest.safeParse(body);
    if (!parsed.success) return apiError(requestId, "INVALID_REQUEST");
    const result = await reconcileMobileMutation(identity, accessDigest, parsed.data.operation, key);
    if (result.status === "recorded") {
      if (!parsed.data.operation.startsWith("adjustment.")) revalidateInsightsAfterReceipt();
      return apiData(requestId, { status: result.status, id: result.id });
    }
    if (result.status === "closed") return apiData(requestId, { status: result.status });
    return failure(requestId, result.status);
  });
}
