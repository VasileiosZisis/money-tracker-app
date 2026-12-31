import "server-only";

import { randomUUID } from "node:crypto";

const errors = {
  INVALID_REQUEST: { status: 400, message: "The request is invalid." },
  INVALID_CURSOR: { status: 400, message: "Refresh the transaction list and try again." },
  UNAUTHENTICATED: { status: 401, message: "Authentication is required." },
  GOOGLE_AUTH_FAILED: { status: 401, message: "Google authentication could not be completed." },
  WEB_ACCOUNT_REQUIRED: { status: 403, message: "Sign in on the web before using the mobile app." },
  SETUP_REQUIRED: { status: 403, message: "Complete account setup before opening financial data." },
  RECORD_NOT_FOUND: { status: 404, message: "The record is unavailable." },
  METHOD_NOT_ALLOWED: { status: 405, message: "The request method is unsupported." },
  REQUEST_TOO_LARGE: { status: 413, message: "The request body is too large." },
  EXPORT_TOO_LARGE: { status: 422, message: "This month exceeds the mobile export size limit." },
  CSV_IMPORT_CONFLICT: { status: 409, message: "This import confirmation key was already used or closed." },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: "The request representation is unsupported." },
  VALIDATION_FAILED: { status: 422, message: "Check the highlighted fields." },
  IDEMPOTENCY_CONFLICT: { status: 409, message: "This submission key was already used for a different transaction." },
  STALE_RECORD: { status: 409, message: "The record changed. Review the latest version before trying again." },
  RATE_LIMITED: { status: 429, message: "Too many requests." },
  INTERNAL_ERROR: { status: 500, message: "The request could not be completed." },
  TEMPORARILY_UNAVAILABLE: { status: 503, message: "The service is temporarily unavailable." },
} as const;

export type ApiErrorCode = keyof typeof errors;

export function createApiRequestId(): string {
  return randomUUID();
}

function responseHeaders(requestId: string): Headers {
  return new Headers({ "Cache-Control": "private, no-store", "X-Request-Id": requestId });
}

export function apiData(requestId: string, data: unknown, status = 200): Response {
  return Response.json({ data }, { status, headers: responseHeaders(requestId) });
}

export function apiNoContent(requestId: string): Response {
  return new Response(null, { status: 204, headers: responseHeaders(requestId) });
}

export function apiError(requestId: string, code: ApiErrorCode, options?: {
  retryAfterSeconds?: number;
  bearerChallenge?: boolean;
  allow?: "GET" | "POST" | "GET, POST" | "GET, PATCH" | "GET, PATCH, DELETE" | "PATCH, DELETE";
  fieldErrors?: Record<string, string[]>;
}): Response {
  const { status, message } = errors[code];
  const headers = responseHeaders(requestId);
  const delay = options?.retryAfterSeconds;
  if (delay !== undefined && Number.isSafeInteger(delay) && delay > 0) headers.set("Retry-After", String(delay));
  if (options?.bearerChallenge && status === 401) headers.set("WWW-Authenticate", "Bearer");
  if (options?.allow) headers.set("Allow", options.allow);
  return Response.json({ error: { code, message, requestId, ...options?.fieldErrors && { fieldErrors: options.fieldErrors } } }, { status, headers });
}

export function mobileMethodNotAllowed(): Response {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "POST" });
}

export function readOptions(): Response {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "GET" });
}

export function readHead(): Response {
  const response = readOptions();
  return new Response(null, { status: response.status, headers: response.headers });
}
