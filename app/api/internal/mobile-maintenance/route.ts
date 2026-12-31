import { timingSafeEqual } from "node:crypto";
import https from "node:https";

import { cleanupExpiredMobileAuthRecords, mobileAuthCleanupLimits } from "@/lib/auth/mobile/cleanup-service";
import { decodeMobileSecret } from "@/lib/auth/mobile/credentials";
import { cleanupExpiredMobileRateLimits, mobileRateLimitCleanupBatchSize } from "@/lib/auth/mobile/rate-limit";
import { cleanupCsvDrafts } from "@/lib/server/csv-import-draft";

export const runtime = "nodejs";
export const maxDuration = 36;

function reply(status: number): Response {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

function sendHeartbeat(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    // Next.js traces fetch URLs. The heartbeat path is itself a credential.
    const request = https.get({ hostname: "hc-ping.com", path, signal: AbortSignal.timeout(3_000) }, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on("error", () => resolve(false));
  });
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.VERCEL !== "1" || process.env.VERCEL_ENV !== "production") return reply(404);

  const key = decodeMobileSecret(process.env.CRON_SECRET);
  const presented = decodeMobileSecret(/^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") ?? "")?.[1]);
  if (!key || !presented || !timingSafeEqual(key, presented)) return reply(401);

  const heartbeat = /^https:\/\/hc-ping\.com(\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(
    process.env.MOBILE_MAINTENANCE_HEARTBEAT_URL ?? "",
  )?.[1];
  if (!heartbeat) return reply(503);

  const auth = await cleanupExpiredMobileAuthRecords("maintenance");
  const limiter = await cleanupExpiredMobileRateLimits("maintenance");
  const csv = await cleanupCsvDrafts();
  const databaseOk = auth.status === "cleaned" && limiter.status === "cleaned" && csv.status === "cleaned";
  const capacityPressure = databaseOk && (
    auth.challengesDeleted === mobileAuthCleanupLimits.challenges ||
    auth.challengesStored >= 400 ||
    auth.sessionsDeleted === mobileAuthCleanupLimits.sessions ||
    auth.refreshCredentialsDeleted === mobileAuthCleanupLimits.refreshHistory ||
    limiter.bucketsDeleted === mobileRateLimitCleanupBatchSize || limiter.bucketsStored >= 8_000
  );

  console.info("Mobile maintenance batch", {
    authStatus: auth.status,
    limiterStatus: limiter.status,
    csvStatus: csv.status,
    capacityPressure,
    challengesDeleted: auth.status === "cleaned" ? auth.challengesDeleted : null,
    challengesStored: auth.status === "cleaned" ? auth.challengesStored : null,
    sessionsDeleted: auth.status === "cleaned" ? auth.sessionsDeleted : null,
    refreshCredentialsDeleted: auth.status === "cleaned" ? auth.refreshCredentialsDeleted : null,
    bucketsDeleted: limiter.status === "cleaned" ? limiter.bucketsDeleted : null,
    bucketsStored: limiter.status === "cleaned" ? limiter.bucketsStored : null,
    expiredCsvDraftsDeleted: csv.status === "cleaned" ? csv.draftsDeleted : null,
  });

  const healthy = databaseOk && !capacityPressure;
  if (!(await sendHeartbeat(healthy ? heartbeat : `${heartbeat}/fail`))) {
    return reply(503);
  }

  return reply(healthy ? 204 : 503);
}
