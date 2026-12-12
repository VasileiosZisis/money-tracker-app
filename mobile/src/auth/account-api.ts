import type { fetch } from "expo/fetch";

export type AccountPreferences = {
  currency: string;
  timeZone: string | null;
  hasCompletedSetup: boolean;
  setupStatus: "SETUP_REQUIRED" | "TIME_ZONE_REQUIRED" | "COMPLETE";
  localDate: string | null;
  currentMonth: string | null;
};

export type TransactionType = "INCOME" | "EXPENSE";
export type Subcategory = { id: string; name: string };
type CategoryRef = Subcategory & { type: TransactionType; isArchived: boolean };
export type Category = CategoryRef & { subcategories: Subcategory[] };
export type Dashboard = { month: string; localDate: string; currency: string; actualIncome: string; actualExpense: string; netLeft: string };
export type Transaction = {
  id: string; type: TransactionType; amount: string; localDate: string; category: CategoryRef;
  subcategory: Subcategory | null; source: string | null; note: string | null;
};
export type TransactionDetail = Transaction & {
  revision: string; deletionRevision: string;
  planned: {
    type: "BILL" | "INCOME"; id: string; name: string; month: string; paymentSource: "GENERATED" | "LINKED" | null;
  }[];
};
export type CategoryDetail = Category & { revision: string };
export type TransactionPage = { month: string; currency: string; items: Transaction[]; nextCursor: string | null };
export type TransactionFilters = { month?: string; type?: TransactionType; categoryId?: string; subcategoryId?: string; cursor?: string };
export type ExpenseInput = {
  type: TransactionType; amount: string; localDate: string; categoryId: string;
  subcategoryId: string | null; source: string | null; note: string | null;
};
export type FinanceMutation =
  | { operation: "transaction.update"; id: string; revision: string; input: ExpenseInput }
  | { operation: "transaction.delete"; id: string; revision: string }
  | { operation: "category.create"; input: { name: string; type: TransactionType; subcategoryNames: string[] } }
  | { operation: "category.update"; id: string; revision: string; name?: string; renamed: Subcategory[]; added: string[]; removed: string[] }
  | { operation: "category.lifecycle"; id: string; revision: string; archived: boolean };
export type FinanceMutationOperation = FinanceMutation["operation"];

type Challenge = { challengeId: string; nonce: string; expiresAt: string };
export type Tokens = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

const errorCodes = [
  "GOOGLE_AUTH_FAILED", "WEB_ACCOUNT_REQUIRED", "UNAUTHENTICATED", "RATE_LIMITED", "TEMPORARILY_UNAVAILABLE",
  "SETUP_REQUIRED", "INVALID_CURSOR", "VALIDATION_FAILED", "IDEMPOTENCY_CONFLICT",
  "STALE_RECORD", "RECORD_NOT_FOUND",
] as const;
type ErrorCode = typeof errorCodes[number] | "NETWORK" | "INVALID_RESPONSE";

export class AccountApiError extends Error {
  constructor(
    readonly code: ErrorCode, readonly status?: number, readonly retryAfterSeconds?: number,
    readonly fieldErrors?: Partial<Record<keyof ExpenseInput | "name" | "transaction" | "renamed" | "added" | "removed" | "subcategoryNames", string>>,
  ) {
    super(code);
  }
}

function expenseFields(value: unknown) {
  const messages: NonNullable<AccountApiError["fieldErrors"]> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return messages;
  const fields = value as Record<string, unknown>;
  for (const field of ["type", "amount", "localDate", "categoryId", "subcategoryId", "source", "note",
    "name", "transaction", "renamed", "added", "removed", "subcategoryNames"] as const) {
    const list = fields[field];
    if (Array.isArray(list) && typeof list[0] === "string" && list[0].length <= 180) messages[field] = list[0];
  }
  return messages;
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

const monthFormat = /^\d{4}-(0[1-9]|1[0-2])$/;
const dateFormat = /^\d{4}-\d{2}-\d{2}$/;
const currencyFormat = /^[A-Z]{3}$/;
const positiveMoneyFormat = /^\d+\.\d{2}$/;
const revisionFormat = /^[a-f0-9]{64}$/;
const recordIdFormat = /^[A-Za-z0-9_-]{1,256}$/;

function string(value: unknown, pattern?: RegExp): string {
  if (typeof value !== "string" || (pattern && !pattern.test(value))) throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function transactionType(value: unknown): TransactionType {
  if (value !== "INCOME" && value !== "EXPENSE") throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function subcategory(value: unknown): Subcategory {
  const { id, name } = object(value);
  return { id: string(id), name: string(name) };
}

function categoryRef(value: unknown): CategoryRef {
  const { type, isArchived } = object(value);
  if (typeof isArchived !== "boolean") throw new AccountApiError("INVALID_RESPONSE");
  return { ...subcategory(value), type: transactionType(type), isArchived };
}

function category(value: unknown): Category {
  return { ...categoryRef(value), subcategories: array(object(value).subcategories).map(subcategory) };
}

function transaction(value: unknown): Transaction {
  const row = object(value);
  return {
    id: string(row.id), type: transactionType(row.type),
    amount: string(row.amount, positiveMoneyFormat), localDate: string(row.localDate, dateFormat),
    category: categoryRef(row.category), subcategory: row.subcategory === null ? null : subcategory(row.subcategory),
    source: row.source === null ? null : string(row.source), note: row.note === null ? null : string(row.note),
  };
}

function transactionDetail(value: unknown): TransactionDetail {
  const row = object(value);
  return {
    ...transaction(row), revision: string(row.revision, revisionFormat), deletionRevision: string(row.deletionRevision, revisionFormat),
    planned: array(row.planned).map((value) => {
      const { type, id, name, month, paymentSource } = object(value);
      if (type !== "BILL" && type !== "INCOME") throw new AccountApiError("INVALID_RESPONSE");
      if (paymentSource !== null && paymentSource !== "GENERATED" && paymentSource !== "LINKED") {
        throw new AccountApiError("INVALID_RESPONSE");
      }
      return { type, id: string(id, recordIdFormat), name: string(name), month: string(month, monthFormat), paymentSource };
    }),
  };
}

function dashboard(value: unknown): Dashboard {
  const data = object(value);
  return {
    month: string(data.month, monthFormat),
    localDate: string(data.localDate, dateFormat),
    currency: string(data.currency, currencyFormat),
    actualIncome: string(data.actualIncome, positiveMoneyFormat),
    actualExpense: string(data.actualExpense, positiveMoneyFormat),
    netLeft: string(data.netLeft, /^-?\d+\.\d{2}$/),
  };
}

function transactionPage(value: unknown): TransactionPage {
  const data = object(value);
  return {
    month: string(data.month, monthFormat),
    currency: string(data.currency, currencyFormat),
    nextCursor: data.nextCursor === null ? null : string(data.nextCursor),
    items: array(data.items).map(transaction),
  };
}

function withQuery(path: string, values: TransactionFilters | { type?: TransactionType; includeArchived: "true" | "false" }) {
  const fields = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined) fields.set(key, value);
  const query = fields.toString();
  return query ? path + "?" + query : path;
}

export function createAccountApi(origin: string, fetchRequest: typeof fetch) {
  async function request(path: string, signal?: AbortSignal, body?: Record<string, unknown>,
    accessToken?: string, sessionSignal?: AbortSignal, idempotencyKey?: string, successStatus = 200, method = body ? "POST" : "GET") {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted || sessionSignal?.aborted) abort();
    signal?.addEventListener("abort", abort);
    sessionSignal?.addEventListener("abort", abort);
    const timeout = setTimeout(abort, 30_000);
    try {
      const response = await fetchRequest(origin + "/api/v1/" + path, {
        method,
        headers: {
          Accept: "application/json",
          ...(body && { "Content-Type": "application/json" }),
          ...(accessToken && { Authorization: "Bearer " + accessToken }),
          ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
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
          knownCode === "VALIDATION_FAILED" ? expenseFields(payload?.error?.fieldErrors) : undefined,
        );
      }
      if (response.status !== successStatus || !/^application\/json\b/i.test(response.headers.get("Content-Type") ?? "")) {
        throw new AccountApiError("INVALID_RESPONSE", response.status);
      }
      return object(await response.json()).data;
    } catch (error) {
      if (error instanceof AccountApiError) throw error;
      throw new AccountApiError("NETWORK");
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      sessionSignal?.removeEventListener("abort", abort);
    }
  }

  function recordPath(path: string, id: string) {
    return path + "/" + string(id, recordIdFormat);
  }

  async function mutation(input: FinanceMutation, key: string, token: string, sessionSignal: AbortSignal) {
    let path: string;
    let body: Record<string, unknown>;
    let method = "POST";
    let status = 200;
    switch (input.operation) {
      case "transaction.update":
        path = recordPath("transactions", input.id);
        method = "PATCH";
        body = { revision: input.revision, transaction: input.input };
        break;
      case "transaction.delete":
        path = recordPath("transactions", input.id);
        method = "DELETE";
        body = { revision: input.revision };
        break;
      case "category.create":
        path = "categories";
        status = 201;
        body = input.input;
        break;
      case "category.update":
        path = recordPath("categories", input.id);
        method = "PATCH";
        body = { revision: input.revision, name: input.name, renamed: input.renamed, added: input.added, removed: input.removed };
        break;
      case "category.lifecycle":
        path = recordPath("categories", input.id) + "/lifecycle";
        body = { revision: input.revision, archived: input.archived };
        break;
    }
    return { id: string(object(await request(path, undefined, body, token, sessionSignal, key, status, method)).id, recordIdFormat) };
  }

  async function reconcile(path: string, body: Record<string, unknown>, key: string, accessToken: string, sessionSignal: AbortSignal) {
    const value = object(await request(path, undefined, body, accessToken, sessionSignal, key));
    if (value.status === "closed") return { status: "closed" } as const;
    if (value.status === "recorded") return { status: "recorded", id: string(value.id, recordIdFormat) } as const;
    throw new AccountApiError("INVALID_RESPONSE");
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
    async dashboard(accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return dashboard(await request("dashboard", signal, undefined, accessToken, sessionSignal));
    },
    async categories(type: TransactionType | undefined, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal, includeArchived = true): Promise<Category[]> {
      const path = withQuery("categories", { type, includeArchived: includeArchived ? "true" : undefined });
      return array(object(await request(path, signal, undefined, accessToken, sessionSignal)).items).map(category);
    },
    async transactions(filters: TransactionFilters, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return transactionPage(await request(withQuery("transactions", filters), signal, undefined, accessToken, sessionSignal));
    },
    async transactionDetail(id: string, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return transactionDetail(await request(recordPath("transactions", id), signal, undefined, accessToken, sessionSignal));
    },
    async categoryDetail(id: string, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal): Promise<CategoryDetail> {
      const value = object(await request(recordPath("categories", id), signal, undefined, accessToken, sessionSignal));
      return { ...category(value), revision: string(value.revision, revisionFormat) };
    },
    mutation,
    async createExpense(input: ExpenseInput, key: string, accessToken: string, sessionSignal: AbortSignal) {
      const value = object(await request("transactions", undefined, input, accessToken, sessionSignal, key, 201));
      if (!isStringMatching(value.id, /^[A-Za-z0-9_-]{1,256}$/)) throw new AccountApiError("INVALID_RESPONSE");
      return { id: value.id };
    },
    reconcileExpense: (key: string, accessToken: string, sessionSignal: AbortSignal) =>
      reconcile("transactions/reconcile", {}, key, accessToken, sessionSignal),
    reconcileMutation: (operation: FinanceMutationOperation, key: string, accessToken: string, sessionSignal: AbortSignal) =>
      reconcile("finance/reconcile", { operation }, key, accessToken, sessionSignal),
    async logout(refreshToken: string) {
      if (await request("auth/logout", undefined, { refreshToken }) !== null) {
        throw new AccountApiError("INVALID_RESPONSE");
      }
    },
  };
}

export type AccountApi = ReturnType<typeof createAccountApi>;
