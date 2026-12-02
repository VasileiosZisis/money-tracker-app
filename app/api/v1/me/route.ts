import { apiData, apiError, createApiRequestId } from "@/lib/api/v1/http";
import { requireMobileBearer } from "@/lib/api/v1/mobile-bearer";
import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import { AccountNotFoundError, loadAccountPreferences } from "@/lib/server/account-preferences";
import { resolveAccountSetup } from "@/lib/server/account-setup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireMobileBearer(request);
  if (auth.status === "rejected") return auth.response;

  const { requestId } = auth;
  if (new URL(request.url).search || request.body !== null) {
    return apiError(requestId, "INVALID_REQUEST");
  }

  try {
    const account = await loadAccountPreferences(auth.identity.userId);
    const { setupStatus, timeZone } = resolveAccountSetup(account);
    const localDate = timeZone === null ? null : getLocalDateInTimeZone(timeZone);
    return apiData(requestId, {
      currency: account.currency,
      timeZone,
      hasCompletedSetup: account.hasCompletedSetup,
      setupStatus,
      localDate,
      currentMonth: localDate?.slice(0, 7) ?? null,
    });
  } catch (error) {
    return error instanceof AccountNotFoundError
      ? apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true })
      : apiError(requestId, "TEMPORARILY_UNAVAILABLE");
  }
}

export function OPTIONS() {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "GET" });
}

export function HEAD() {
  const response = OPTIONS();
  return new Response(null, { status: response.status, headers: response.headers });
}
