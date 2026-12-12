import { categoryEdit, readFinanceRecord } from "@/lib/api/v1/finance-records";
import { apiError, createApiRequestId } from "@/lib/api/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = readFinanceRecord("category");
export const PATCH = categoryEdit;

export function OPTIONS() {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "GET, PATCH" });
}

export function HEAD() {
  const { status, headers } = OPTIONS();
  return new Response(null, { status, headers });
}
