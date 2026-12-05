import "server-only";

import { digestMobileToken } from "@/lib/auth/mobile/credentials";
import { hasTrustedMobileSource, isMobileAuthApiEnabled, isMobileRequestOriginAllowed, isProductionMobilePilot } from "@/lib/auth/mobile/enablement";
import { authenticateMobileAccess } from "@/lib/auth/mobile/session-service";

import { apiError, createApiRequestId } from "./http";
import { mobileAuthFailure } from "./mobile-auth-errors";

type MobileBearerResult =
  | { status: "authenticated"; requestId: string; identity: { userId: string; sessionId: string }; accessDigest: Uint8Array }
  | { status: "rejected"; response: Response };

export async function requireMobileBearer(request: Pick<Request, "headers" | "url">): Promise<MobileBearerResult> {
  const requestId = createApiRequestId();
  if (!isMobileAuthApiEnabled()) {
    return { status: "rejected", response: apiError(requestId, "TEMPORARILY_UNAVAILABLE") };
  }
  try {
    const requiresTrustedSource = isProductionMobilePilot() ||
      process.env.VERCEL !== "1" || process.env.MOBILE_AUTH_PRIVATE_PROXY_KEY !== undefined;
    if (!isMobileRequestOriginAllowed(request) || (requiresTrustedSource && !hasTrustedMobileSource(request))) {
      return { status: "rejected", response: apiError(requestId, "TEMPORARILY_UNAVAILABLE") };
    }

    const header = request.headers.get("authorization");
    const token = header && /^Bearer +([^ ,\t]+)$/i.exec(header)?.[1];
    const accessDigest = digestMobileToken("access", token);
    if (!accessDigest) {
      return {
        status: "rejected",
        response: mobileAuthFailure(requestId, { status: "invalid_credential" }, { bearerChallenge: true }),
      };
    }

    const result = await authenticateMobileAccess(token);
    if (result.status !== "authenticated") {
      return { status: "rejected", response: mobileAuthFailure(requestId, result, { bearerChallenge: true }) };
    }
    return { status: "authenticated", requestId, identity: { userId: result.userId, sessionId: result.sessionId }, accessDigest };
  } catch {
    return { status: "rejected", response: apiError(requestId, "INTERNAL_ERROR") };
  }
}
