import "server-only";

import { admitMobileRateLimit } from "@/lib/auth/mobile/rate-limit";
import { createMobileTransaction, reconcileMobileTransaction } from "@/lib/server/mobile-transaction-create";
import { revalidateInsightsAfterReceipt, revalidateTransactionPaths } from "@/lib/server/revalidate-transaction-paths";
import { mobileTransactionInputSchema } from "@/lib/validators/transaction";
import { apiData, apiError, createApiRequestId } from "./http";
import { parseApiJsonObject } from "./json-request";
import { mobileAuthFailure } from "./mobile-auth-errors";
import { requireMobileBearer } from "./mobile-bearer";

const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Authorized = Extract<Awaited<ReturnType<typeof requireMobileBearer>>, { status: "authenticated" }>;

export async function financeWriteRequest(
  request: Request,
  handle: (auth: Authorized, key: string, body: Record<string, unknown>) => Promise<Response>,
) {
  const auth = await requireMobileBearer(request);
  if (auth.status === "rejected") return auth.response;
  const { requestId } = auth;
  try {
    const key = request.headers.get("idempotency-key");
    if (!key || !uuidV4.test(key) || new URL(request.url).search) return apiError(requestId, "INVALID_REQUEST");
    const body = await parseApiJsonObject(request);
    if (!body.ok) return apiError(requestId, body.code);
    const admission = await admitMobileRateLimit({ policy: "financial_write_account", userId: auth.identity.userId });
    if (admission.status !== "allowed") return mobileAuthFailure(requestId, admission);

    return await handle(auth, key.toLowerCase(), body.value);
  } catch {
    return apiError(requestId, "INTERNAL_ERROR");
  }
}

export function transactionsPost(request: Request) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    if (Object.keys(body).some((field) => !Object.hasOwn(mobileTransactionInputSchema.shape, field))) {
      return apiError(requestId, "INVALID_REQUEST");
    }
    const input = mobileTransactionInputSchema.safeParse(body);
    if (!input.success) {
      return apiError(requestId, "VALIDATION_FAILED", { fieldErrors: input.error.flatten().fieldErrors });
    }
    const result = await createMobileTransaction(identity, accessDigest, key, input.data);
    switch (result.status) {
      case "created":
      case "replayed":
        try {
          revalidateTransactionPaths();
        } catch {
          // A committed write remains successful even if a web view cannot be invalidated.
        }
        return apiData(requestId, { id: result.id }, 201);
      case "setup_required":
        return apiError(requestId, "SETUP_REQUIRED");
      case "conflict":
        return apiError(requestId, "IDEMPOTENCY_CONFLICT");
      case "invalid_classification":
        return apiError(requestId, "VALIDATION_FAILED", { fieldErrors: { [result.error.field]: [result.error.message] } });
      case "invalid_credential":
        return apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true });
      case "database_unavailable":
        return apiError(requestId, "TEMPORARILY_UNAVAILABLE");
      case "missing":
      case "stale":
        return apiError(requestId, "INTERNAL_ERROR");
    }
  });
}

export function reconcileTransactionPost(request: Request) {
  return financeWriteRequest(request, async ({ requestId, identity, accessDigest }, key, body) => {
    if (Object.keys(body).length) return apiError(requestId, "INVALID_REQUEST");
    const result = await reconcileMobileTransaction(identity, accessDigest, key);
    switch (result.status) {
      case "recorded":
        revalidateInsightsAfterReceipt();
        return apiData(requestId, { status: result.status, id: result.id });
      case "closed":
        return apiData(requestId, { status: result.status });
      case "setup_required":
        return apiError(requestId, "SETUP_REQUIRED");
      case "invalid_credential":
        return apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true });
      case "database_unavailable":
        return apiError(requestId, "TEMPORARILY_UNAVAILABLE");
    }
  });
}

export function transactionOptions() {
  return apiError(createApiRequestId(), "METHOD_NOT_ALLOWED", { allow: "GET, POST" });
}

export function transactionHead() {
  const response = transactionOptions();
  return new Response(null, { status: response.status, headers: response.headers });
}
