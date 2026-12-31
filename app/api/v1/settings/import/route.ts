import { z } from "zod";

import { apiData, apiError } from "@/lib/api/v1/http";
import { parseApiJsonObject } from "@/lib/api/v1/json-request";
import { mobileAuthFailure } from "@/lib/api/v1/mobile-auth-errors";
import { requireMobileBearer } from "@/lib/api/v1/mobile-bearer";
import { admitMobileRateLimit } from "@/lib/auth/mobile/rate-limit";
import { csvChunkBytes, csvChunkCounts, modifyCsvDraft, uploadCsvChunk } from "@/lib/server/csv-import-draft";
import { confirmCsvImport, previewCsvImport, reconcileCsvImport, reviewCsvImport } from "@/lib/server/csv-import";
import { revalidateCategoryPaths } from "@/lib/server/revalidate-category-paths";
import { revalidateTransactionPaths } from "@/lib/server/revalidate-transaction-paths";
import { importColumnMappingSchema } from "@/lib/validators/import";
import { isPostgresText } from "@/lib/validators/postgres-text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const keySchema = z.string().regex(uuid);
const tokenSchema = z.string().regex(/^[\da-f]{64}$/);
const draft = { draftId: keySchema };
const preview = { ...draft, fileName: z.string().trim().min(1).max(255).refine(isPostgresText),
  mimeType: z.string().trim().max(120), mapping: importColumnMappingSchema };
const review = { ...preview, previewAt: z.iso.datetime(), previewToken: tokenSchema };
const bodySchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["start", "discard", "clear_decisions"]), ...draft }),
  z.strictObject({ action: z.literal("preview"), ...preview }),
  z.strictObject({ action: z.literal("review"), ...review }),
  z.strictObject({ action: z.literal("confirm"), ...review, reviewToken: tokenSchema }),
  z.strictObject({ action: z.literal("reconcile") }),
]);

function failure(requestId: string, result: { status: string; message?: string }) {
  switch (result.status) {
    case "invalid_credential": return apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true });
    case "setup_required": return apiError(requestId, "SETUP_REQUIRED");
    case "missing": return apiError(requestId, "RECORD_NOT_FOUND");
    case "stale": return apiError(requestId, "STALE_RECORD");
    case "conflict": return apiError(requestId, "CSV_IMPORT_CONFLICT");
    case "invalid": return apiError(requestId, "VALIDATION_FAILED", result.message ? { fieldErrors: { csv: [result.message] } } : undefined);
    default: return apiError(requestId, "TEMPORARILY_UNAVAILABLE");
  }
}

function streamedData(requestId: string, data: unknown) {
  const encoded = new TextEncoder().encode(JSON.stringify({ data }));
  let offset = 0;
  return new Response(new ReadableStream<Uint8Array>({ pull(controller) {
    const end = Math.min(offset + 64 * 1024, encoded.length);
    controller.enqueue(encoded.subarray(offset, end));
    offset = end;
    if (offset >= encoded.length) controller.close();
  } }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store", "X-Request-Id": requestId } });
}

export async function PUT(request: Request) {
  const auth = await requireMobileBearer(request);
  if (auth.status === "rejected") return auth.response;
  const { requestId } = auth;
  const params = new URL(request.url).searchParams;
  const draftId = params.get("draft");
  const kind = params.get("kind");
  const rawPosition = params.get("position");
  if ([...params].length !== 3 || !draftId || !uuid.test(draftId) || (kind !== "file" && kind !== "decisions") ||
      rawPosition === null || !/^(?:0|[1-9][0-9]?)$/.test(rawPosition) || Number(rawPosition) >= csvChunkCounts[kind]) {
    return apiError(requestId, "INVALID_REQUEST");
  }
  if (request.headers.get("content-type") !== "application/octet-stream" || request.headers.has("content-encoding")) {
    return apiError(requestId, "UNSUPPORTED_MEDIA_TYPE");
  }
  if (!request.body) return apiError(requestId, "INVALID_REQUEST");
  const admission = await admitMobileRateLimit({ policy: "financial_write_account", userId: auth.identity.userId });
  if (admission.status !== "allowed") return mobileAuthFailure(requestId, admission);
  const reader = request.body.getReader();
  let length = 0;
  const bytes = new Uint8Array(csvChunkBytes);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (length + value.byteLength > csvChunkBytes) {
        void reader.cancel().catch(() => {});
        return apiError(requestId, "REQUEST_TOO_LARGE");
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
  } catch { return apiError(requestId, "INVALID_REQUEST"); }
  finally { reader.releaseLock(); }
  if (!length) return apiError(requestId, "INVALID_REQUEST");
  const result = await uploadCsvChunk(auth, draftId, kind, Number(rawPosition), bytes.subarray(0, length));
  return result.status === "ok" ? apiData(requestId, { accepted: true }) : failure(requestId, result);
}

export async function POST(request: Request) {
  const auth = await requireMobileBearer(request);
  if (auth.status === "rejected") return auth.response;
  const { requestId } = auth;
  if (new URL(request.url).search) return apiError(requestId, "INVALID_REQUEST");
  const body = await parseApiJsonObject(request);
  if (!body.ok) return apiError(requestId, body.code);
  const input = bodySchema.safeParse(body.value);
  if (!input.success) return apiError(requestId, "INVALID_REQUEST");
  const command = input.data;
  const requiresKey = command.action === "confirm" || command.action === "reconcile";
  const key = request.headers.get("Idempotency-Key");
  if (requiresKey ? !key || !uuid.test(key) : key !== null) return apiError(requestId, "INVALID_REQUEST");
  const admission = await admitMobileRateLimit({ policy: "financial_write_account", userId: auth.identity.userId });
  if (admission.status !== "allowed") return mobileAuthFailure(requestId, admission);
  try {
    if (command.action === "start" || command.action === "discard" || command.action === "clear_decisions") {
      const result = await modifyCsvDraft(auth, command.draftId, command.action);
      return result.status === "ok" ? apiData(requestId, { accepted: true }) : failure(requestId, result);
    }
    if (command.action === "preview") {
      const result = await previewCsvImport(auth, command);
      return result.status === "preview" ? streamedData(requestId, result.data) : failure(requestId, result);
    }
    if (command.action === "review") {
      const result = await reviewCsvImport(auth, command);
      return result.status === "review" ? streamedData(requestId, result.data) : failure(requestId, result);
    }
    const result = command.action === "confirm" ? await confirmCsvImport(auth, key!, command) : await reconcileCsvImport(auth, key!);
    if (result.status === "closed") return apiData(requestId, { status: "closed" });
    if (result.status === "recorded" || result.status === "saved") {
      try {
        if (result.data.importedCount > 0) revalidateTransactionPaths(true);
        if (result.data.createdCategoryCount || result.data.createdSubcategoryCount) revalidateCategoryPaths();
      } catch { /* The recorded result is authoritative even when revalidation fails. */ }
      return apiData(requestId, { status: "recorded", ...result.data });
    }
    return failure(requestId, result);
  } catch { return apiError(requestId, "TEMPORARILY_UNAVAILABLE"); }
}
