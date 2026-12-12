import { readFinanceRecord, transactionDelete, transactionEdit } from "@/lib/api/v1/finance-records";
import { apiError, createApiRequestId } from "@/lib/api/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = readFinanceRecord("transaction");
export const PATCH = transactionEdit;
export const DELETE = transactionDelete;

export function OPTIONS() {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "GET, PATCH, DELETE" });
}

export function HEAD() {
  const { status, headers } = OPTIONS();
  return new Response(null, { status, headers });
}
