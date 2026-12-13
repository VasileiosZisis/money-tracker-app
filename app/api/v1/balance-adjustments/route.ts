export { adjustmentsGet as GET, adjustmentCreate as POST } from "@/lib/api/v1/balance-adjustments";
import { apiError, createApiRequestId } from "@/lib/api/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "GET, POST" });
}

export function HEAD() {
  const { status, headers } = OPTIONS();
  return new Response(null, { status, headers });
}
