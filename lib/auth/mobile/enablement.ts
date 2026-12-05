import "server-only";

import { decodeMobileSecret } from "./credentials";
import { readMobileGoogleConfig } from "./google-config";
import { identifyMobileRequestSource } from "./request-source";

const productionOrigin = "https://www.cashcontour.com";
const productionHosts = new Set(["www.cashcontour.com", "cashcontour.com"]);

export function isProductionMobilePilot(): boolean {
  return process.env.VERCEL_ENV === "production";
}

function readPilotOwnerId(): string | null {
  const ownerId = process.env.MOBILE_PILOT_OWNER_USER_ID;
  return ownerId && /^c[a-z0-9]{24}$/.test(ownerId) ? ownerId : null;
}

function permitsNonProductionMobile(): boolean {
  return process.env.MOBILE_PILOT_OWNER_USER_ID === undefined &&
    (process.env.VERCEL !== "1" || process.env.VERCEL_ENV === "preview");
}

export function isMobileUserAllowed(userId: string): boolean {
  return isProductionMobilePilot() ? readPilotOwnerId() === userId : permitsNonProductionMobile();
}

export function isMobileAuthApiEnabled(): boolean {
  if (process.env.MOBILE_AUTH_API_ENABLED !== "true") return false;
  if (!isProductionMobilePilot()) return permitsNonProductionMobile();

  const rateKey = process.env.MOBILE_RATE_LIMIT_KEY_SECRET;
  const cursorKey = process.env.MOBILE_TRANSACTION_CURSOR_SECRET;
  const google = readMobileGoogleConfig();
  return process.env.VERCEL === "1" &&
    process.env.MOBILE_AUTH_PRODUCTION_INGRESS === "vercel" &&
    process.env.MOBILE_AUTH_PRIVATE_PROXY_KEY === undefined &&
    readPilotOwnerId() !== null &&
    google.status === "configured" &&
    !!process.env.GOOGLE_CLIENT_ID &&
    google.config.audience !== process.env.GOOGLE_CLIENT_ID &&
    !google.config.allowedPresenters.has(process.env.GOOGLE_CLIENT_ID) &&
    !!decodeMobileSecret(rateKey) && !!decodeMobileSecret(cursorKey) &&
    rateKey !== cursorKey &&
    ![process.env.NEXTAUTH_SECRET, process.env.GOOGLE_CLIENT_SECRET].some(
      (secret) => secret === rateKey || secret === cursorKey,
    );
}

export function isMobileRequestOriginAllowed(request: Pick<Request, "url">): boolean {
  const { origin, hostname } = new URL(request.url);
  return isProductionMobilePilot() ? origin === productionOrigin : !productionHosts.has(hostname.replace(/\.$/, ""));
}

export function hasTrustedMobileSource(request: Pick<Request, "headers">): boolean {
  return identifyMobileRequestSource(request.headers).status === "identified";
}
