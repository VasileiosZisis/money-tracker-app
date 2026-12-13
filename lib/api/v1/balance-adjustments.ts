import "server-only";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteBalanceAdjustmentRecord, normalizedAdjustmentValues, readBalanceAdjustments, saveBalanceAdjustmentRecord,
} from "@/lib/server/balance-adjustment-records";
import { runMobileFinanceWrite } from "@/lib/server/mobile-transaction-create";
import { balanceAdjustmentIdSchema, balanceAdjustmentInputSchema } from "@/lib/validators/balance-adjustment";
import { recordRevisionSchema } from "@/lib/validators/mobile-finance";
import { boundedFinancialGet } from "./financial-reads";
import { apiData, apiError } from "./http";
import { financeWriteRequest } from "./transaction-create";

const createRequest = balanceAdjustmentInputSchema.strict();
const editRequest = z.strictObject({ revision: recordRevisionSchema, adjustment: createRequest });
const deleteRequest = z.strictObject({ revision: recordRevisionSchema });
type Params = { params: Promise<{ id: string }> };

function failure(id: string, status: string) {
  switch (status) {
    case "invalid_credential": return apiError(id, "UNAUTHENTICATED", { bearerChallenge: true });
    case "setup_required": return apiError(id, "SETUP_REQUIRED");
    case "stale": return apiError(id, "STALE_RECORD");
    case "missing": return apiError(id, "RECORD_NOT_FOUND");
    case "conflict": return apiError(id, "IDEMPOTENCY_CONFLICT");
    case "invalid_month": return apiError(id, "VALIDATION_FAILED", {
      fieldErrors: { effectiveMonth: ["Effective month must be a completed month."] },
    });
    default: return apiError(id, "TEMPORARILY_UNAVAILABLE");
  }
}

function writeResponse(id: string, result: { status: string; id?: string }, status = 200) {
  if ((result.status === "created" || result.status === "replayed") && result.id) {
    try { revalidatePath("/dashboard"); } catch { /* The receipt remains authoritative. */ }
    return apiData(id, { id: result.id }, status);
  }
  return failure(id, result.status);
}

export const adjustmentsGet = boundedFinancialGet([], async (id, tx, { userId, currency, localDate }) =>
  apiData(id, { currency, localDate, items: await readBalanceAdjustments(tx, userId) }));

export function adjustmentCreate(request: Request) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const parsed = createRequest.safeParse(body);
    if (!parsed.success) return apiError(requestId, "VALIDATION_FAILED", { fieldErrors: parsed.error.flatten().fieldErrors });
    const result = await runMobileFinanceWrite(identity, accessDigest, "adjustment.create", key,
      normalizedAdjustmentValues(parsed.data), (tx) => saveBalanceAdjustmentRecord(tx, identity.userId, parsed.data));
    return writeResponse(requestId, result, 201);
  });
}

export function adjustmentUpdate(request: Request, context: Params) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const { id } = await context.params;
    if (!balanceAdjustmentIdSchema.safeParse(id).success) return apiError(requestId, "INVALID_REQUEST");
    const parsed = editRequest.safeParse(body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const { path, message } of parsed.error.issues) {
        const field = path[0] === "adjustment" ? path[1] : path[0];
        if (typeof field === "string") (fieldErrors[field] ??= []).push(message);
      }
      return apiError(requestId, "VALIDATION_FAILED", { fieldErrors });
    }
    const { revision, adjustment } = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, "adjustment.update", key,
      [id, revision, ...normalizedAdjustmentValues(adjustment)],
      (tx) => saveBalanceAdjustmentRecord(tx, identity.userId, adjustment, { id, revision }));
    return writeResponse(requestId, result);
  });
}

export function adjustmentDelete(request: Request, context: Params) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const { id } = await context.params;
    const parsed = deleteRequest.safeParse(body);
    if (!balanceAdjustmentIdSchema.safeParse(id).success || !parsed.success) return apiError(requestId, "INVALID_REQUEST");
    const { revision } = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, "adjustment.delete", key,
      [id, revision], (tx) => deleteBalanceAdjustmentRecord(tx, identity.userId, { id, revision }));
    return writeResponse(requestId, result);
  });
}
