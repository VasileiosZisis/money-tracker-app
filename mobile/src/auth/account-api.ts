import type { fetch } from "expo/fetch";

export type AccountPreferences = {
  currency: string;
  timeZone: string | null;
  hasCompletedSetup: boolean;
  setupStatus: "SETUP_REQUIRED" | "TIME_ZONE_REQUIRED" | "COMPLETE";
  localDate: string | null;
  currentMonth: string | null;
};

type Challenge = { challengeId: string; nonce: string; expiresAt: string };
export type Tokens = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

const errorCodes = [
  "GOOGLE_AUTH_FAILED", "WEB_ACCOUNT_REQUIRED", "UNAUTHENTICATED", "RATE_LIMITED", "TEMPORARILY_UNAVAILABLE",
] as const;
type ErrorCode = typeof errorCodes[number] | "NETWORK" | "INVALID_RESPONSE";

export class AccountApiError extends Error {
  constructor(readonly code: ErrorCode, readonly status?: number, readonly retryAfterSeconds?: number) {
    super(code);
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AccountApiError("INVALID_RESPONSE");
  return value as Record<string, unknown>;
}

const isStringMatching = (value: unknown, pattern: RegExp): value is string =>
  typeof value === "string" && pattern.test(value);
const isInstant = (value: unknown): value is string =>
  isStringMatching(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/) && Number.isFinite(Date.parse(value));

export function isRefreshToken(value: unknown): value is string {
  return isStringMatching(value, /^mr1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/);
}

function tokens(value: unknown): Tokens {
  const { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt } = object(value);
  if (!isStringMatching(accessToken, /^ma1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/) ||
      !isRefreshToken(refreshToken) || !isInstant(accessTokenExpiresAt) || !isInstant(refreshTokenExpiresAt)) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt };
}

function challenge(value: unknown): Challenge {
  const { challengeId, nonce, expiresAt } = object(value);
  if (!isStringMatching(challengeId, /^mc1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/) ||
      !isStringMatching(nonce, /^[a-f0-9]{64}$/) || !isInstant(expiresAt)) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return { challengeId, nonce, expiresAt };
}

function preferences(value: unknown): AccountPreferences {
  const { currency, timeZone, hasCompletedSetup, setupStatus, localDate, currentMonth } = object(value);
  if (!isStringMatching(currency, /^[A-Z]{3}$/) || typeof hasCompletedSetup !== "boolean" ||
      (timeZone !== null && (typeof timeZone !== "string" || !timeZone)) ||
      setupStatus !== (!hasCompletedSetup ? "SETUP_REQUIRED" : timeZone === null ? "TIME_ZONE_REQUIRED" : "COMPLETE") ||
      (timeZone === null
        ? localDate !== null || currentMonth !== null
        : !isStringMatching(localDate, /^\d{4}-\d{2}-\d{2}$/) || currentMonth !== localDate.slice(0, 7))) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return {
    currency, timeZone, hasCompletedSetup,
    setupStatus: !hasCompletedSetup ? "SETUP_REQUIRED" : timeZone === null ? "TIME_ZONE_REQUIRED" : "COMPLETE",
    localDate: localDate as string | null,
    currentMonth: currentMonth as string | null,
  };
}

export function createAccountApi(origin: string, fetchRequest: typeof fetch) {
  async function request(path: string, signal?: AbortSignal, body?: Record<string, string>, accessToken?: string) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener("abort", abort);
    const timeout = setTimeout(abort, 30_000);
    try {
      const response = await fetchRequest(origin + "/api/v1/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          Accept: "application/json",
          ...(body && { "Content-Type": "application/json" }),
          ...(accessToken && { Authorization: "Bearer " + accessToken }),
        },
        credentials: "omit",
        redirect: "error",
        body: body && JSON.stringify(body),
        signal: controller.signal,
      });
      if (response.status === 204) return null;
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const knownCode = errorCodes.find((code) => code === payload?.error?.code);
        const retryAfter = Number(response.headers.get("Retry-After"));
        throw new AccountApiError(
          knownCode ?? "INVALID_RESPONSE", response.status,
          Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
        );
      }
      if (response.status !== 200 || !/^application\/json\b/i.test(response.headers.get("Content-Type") ?? "")) {
        throw new AccountApiError("INVALID_RESPONSE", response.status);
      }
      return object(await response.json()).data;
    } catch (error) {
      if (error instanceof AccountApiError) throw error;
      throw new AccountApiError("NETWORK");
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }

  return {
    async challenge(signal: AbortSignal) {
      return challenge(await request("auth/google/challenge", signal, {}));
    },
    async exchange(challengeId: string, idToken: string, signal: AbortSignal) {
      return tokens(await request("auth/google/exchange", signal, { challengeId, idToken }));
    },
    async refresh(refreshToken: string, signal: AbortSignal) {
      return tokens(await request("auth/refresh", signal, { refreshToken }));
    },
    async me(accessToken: string, signal: AbortSignal) {
      return preferences(await request("me", signal, undefined, accessToken));
    },
    async logout(refreshToken: string) {
      if (await request("auth/logout", undefined, { refreshToken }) !== null) {
        throw new AccountApiError("INVALID_RESPONSE");
      }
    },
  };
}

export type AccountApi = ReturnType<typeof createAccountApi>;
