import "server-only";

import { applyPlanningMutation, normalizedPlanMutation, readPlanningCandidates, readPlanningItem,
  readPlanningMonth, readPlanningTemplates } from "@/lib/server/planning-records";
import { runMobileFinanceWrite } from "@/lib/server/mobile-transaction-create";
import { revalidatePlanningPaths } from "@/lib/server/revalidate-planning-paths";
import { ownedRecordIdSchema, recordRevisionSchema } from "@/lib/validators/mobile-finance";
import { planMonthSchema, planTypeSchema, plansMutationSchema } from "@/lib/validators/planning";
import { boundedFinancialGet } from "./financial-reads";
import { apiData, apiError } from "./http";
import { readTransactionCursorKey } from "./transaction-cursor";
import { financeWriteRequest } from "./transaction-create";

export const plannedGet = boundedFinancialGet(
  ["view", "type", "month", "id", "active", "showHandled", "page", "revision", "cursor", "snapshot"],
  async (id, tx, account, query) => {
    const { userId, currency, localDate } = account;
    const type = planTypeSchema.safeParse(query.get("type"));
    const record = ownedRecordIdSchema.safeParse(query.get("id"));
    const rawPage = query.get("page") ?? "0";
    if ((query.has("type") && !type.success) || (query.has("id") && !record.success) || !/^(?:0|[1-9]\d{0,3})$/.test(rawPage)) {
      return apiError(id, "INVALID_REQUEST");
    }
    const page = Number(rawPage);
    const snapshot = query.get("snapshot");
    if (page ? !recordRevisionSchema.safeParse(snapshot).success : snapshot !== undefined) return apiError(id, "INVALID_REQUEST");
    const month = query.get("month") ?? account.month;
    const view = query.get("view") ?? "monthly";
    if (view !== "candidates" && query.has("cursor")) return apiError(id, "INVALID_REQUEST");
    if (view === "templates") {
      const active = query.get("active");
      if (query.has("month") || query.has("showHandled") || query.has("revision") ||
          (active !== undefined && active !== "true" && active !== "false") || (record.success && page)) {
        return apiError(id, "INVALID_REQUEST");
      }
      const result = await readPlanningTemplates(tx, userId, {
        type: type.data, id: record.data, active: active === undefined ? undefined : active === "true", page,
      });
      if (page && result.snapshotRevision !== snapshot) return apiError(id, "STALE_RECORD");
      if (record.success && !result.items[0]) return apiError(id, "RECORD_NOT_FOUND");
      return apiData(id, { currency, ...result });
    }
    if (!planMonthSchema.safeParse(month).success || query.has("active")) return apiError(id, "INVALID_REQUEST");
    if (view === "candidates") {
      const revision = recordRevisionSchema.safeParse(query.get("revision"));
      if (!type.success || !record.success || !revision.success || query.has("showHandled") || query.has("page")) {
        return apiError(id, "INVALID_REQUEST");
      }
      const key = readTransactionCursorKey();
      if (!key) return apiError(id, "TEMPORARILY_UNAVAILABLE");
      const result = await readPlanningCandidates(tx, userId, type.data, record.data, month, localDate, revision.data, key, query.get("cursor"));
      if (result.status === "invalid_cursor") return apiError(id, "INVALID_CURSOR");
      if (result.status !== "read") return apiError(id, result.status === "missing" ? "RECORD_NOT_FOUND" : "STALE_RECORD");
      return apiData(id, { currency, items: result.items, nextCursor: result.nextCursor });
    }
    if (view !== "monthly" || query.has("revision")) return apiError(id, "INVALID_REQUEST");
    const showHandled = query.get("showHandled");
    if (record.success) {
      if (!type.success || page || showHandled !== undefined) return apiError(id, "INVALID_REQUEST");
      const item = await readPlanningItem(tx, userId, type.data, record.data, month, localDate);
      return item ? apiData(id, { currency, item }) : apiError(id, "RECORD_NOT_FOUND");
    }
    if (showHandled !== undefined && showHandled !== "true" && showHandled !== "false") return apiError(id, "INVALID_REQUEST");
    const result = await readPlanningMonth(tx, userId, month, localDate, {
      type: type.data, page, showHandled: showHandled !== "false",
    });
    if (page && result.snapshotRevision !== snapshot) return apiError(id, "STALE_RECORD");
    return apiData(id, { currency, month, ...result });
  },
);

export function plannedWrite(request: Request) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    const parsed = plansMutationSchema.safeParse(body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const { path, message } of parsed.error.issues) {
        const field = path[0] === "input" ? path[1] : path[0];
        if (typeof field === "string") (fieldErrors[field] ??= []).push(message);
      }
      return apiError(requestId, "VALIDATION_FAILED", { fieldErrors });
    }
    const command = parsed.data;
    const result = await runMobileFinanceWrite(identity, accessDigest, command.operation, key, normalizedPlanMutation(command),
      (tx) => applyPlanningMutation(tx, identity.userId, command));
    switch (result.status) {
      case "created":
      case "replayed":
        try { revalidatePlanningPaths(command.operation); } catch { /* The receipt remains authoritative. */ }
        return apiData(requestId, { id: result.id }, command.operation === "plan.create" ? 201 : 200);
      case "stale": return apiError(requestId, "STALE_RECORD");
      case "missing": return apiError(requestId, "RECORD_NOT_FOUND");
      case "conflict": return apiError(requestId, "IDEMPOTENCY_CONFLICT");
      case "invalid_credential": return apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true });
      case "setup_required": return apiError(requestId, "SETUP_REQUIRED");
      case "invalid_classification":
        return apiError(requestId, "VALIDATION_FAILED", { fieldErrors: { [result.error.field]: [result.error.message] } });
      default: return apiError(requestId, "TEMPORARILY_UNAVAILABLE");
    }
  });
}
