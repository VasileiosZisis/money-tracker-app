import { apiError, createApiRequestId } from "@/lib/api/v1/http";

export { plannedGet as GET, plannedWrite as POST } from "@/lib/api/v1/planning";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "GET, POST" });
}

export function HEAD() {
  const { status, headers } = OPTIONS();
  return new Response(null, { status, headers });
}
