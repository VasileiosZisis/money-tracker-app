import { revalidatePath } from "next/cache";

import { apiData, apiError } from "@/lib/api/v1/http";
import { parseApiJsonObject } from "@/lib/api/v1/json-request";
import { mobileAuthFailure } from "@/lib/api/v1/mobile-auth-errors";
import { requireMobileBearer } from "@/lib/api/v1/mobile-bearer";
import { admitMobileRateLimit } from "@/lib/auth/mobile/rate-limit";
import { getSupportedTimeZones } from "@/lib/dates/time-zone";
import { readMobileTimeZoneSettings, updateMobileAccountTimeZone, validateAccountTimeZone } from "@/lib/server/account-preferences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireMobileBearer(request);
  if (auth.status === "rejected") return auth.response;
  const { requestId, identity, accessDigest } = auth;
  if (request.body !== null || new URL(request.url).search) return apiError(requestId, "INVALID_REQUEST");
  const result = await readMobileTimeZoneSettings(identity, accessDigest);
  if (result.status === "setup_required") return apiError(requestId, "SETUP_REQUIRED");
  if (result.status !== "ready") return mobileAuthFailure(requestId, result, { bearerChallenge: true });
  const { timeZone, revision } = result;
  return apiData(requestId, { timeZone, revision, choices: getSupportedTimeZones() });
}

export async function PATCH(request: Request) {
  const auth = await requireMobileBearer(request);
  if (auth.status === "rejected") return auth.response;
  const { requestId, identity, accessDigest } = auth;
  if (new URL(request.url).search) return apiError(requestId, "INVALID_REQUEST");
  const body = await parseApiJsonObject(request);
  if (!body.ok) return apiError(requestId, body.code);
  const { timeZone, revision } = body.value;
  if (Object.keys(body.value).some((key) => key !== "timeZone" && key !== "revision") ||
      typeof revision !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(revision) ||
      !Number.isFinite(Date.parse(revision)) || new Date(revision).toISOString() !== revision || revision.startsWith("0000")) {
    return apiError(requestId, "INVALID_REQUEST");
  }
  const parsed = validateAccountTimeZone(timeZone);
  if (!parsed.success || !getSupportedTimeZones().includes(parsed.data)) return apiError(requestId, "VALIDATION_FAILED");
  const admission = await admitMobileRateLimit({ policy: "financial_write_account", userId: identity.userId });
  if (admission.status !== "allowed") return mobileAuthFailure(requestId, admission);
  const result = await updateMobileAccountTimeZone(identity, accessDigest, parsed.data, revision);
  if (result.status === "stale") return apiError(requestId, "STALE_RECORD");
  if (result.status === "setup_required") return apiError(requestId, "SETUP_REQUIRED");
  if (result.status !== "saved") return mobileAuthFailure(requestId, result, { bearerChallenge: true });
  for (const path of ["/settings", "/dashboard", "/transactions", "/planned", "/insights"]) revalidatePath(path);
  return apiData(requestId, { timeZone: result.timeZone, localDate: result.localDate, currentMonth: result.currentMonth });
}
