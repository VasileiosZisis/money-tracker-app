import "server-only";

import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import type { MobileTransaction } from "@/lib/auth/mobile/mobile-transaction";
import { AccountNotFoundError, loadAccountPreferences } from "@/lib/server/account-preferences";
import { resolveAccountSetup } from "@/lib/server/account-setup";
import { readCategoryReferences, readMonthlyActuals, readTransactionFilterErrors, readTransactions, type TransactionFilters } from "@/lib/server/financial-reads";
import { readMobileFinanceWithAccount, type LockedFinancialAccount } from "@/lib/server/mobile-transaction-create";

import { apiData, apiError } from "./http";
import { requireMobileBearer } from "./mobile-bearer";
import { decodeTransactionCursor, encodeTransactionCursor, readTransactionCursorKey } from "./transaction-cursor";

type Query = ReadonlyMap<string, string>;

function parseQuery(request: Request, keys: readonly string[]): Query | null {
  const { search, searchParams } = new URL(request.url);
  if (request.body !== null || search.length > 4096) return null;
  try {
    decodeURIComponent(search); // Reject invalid percent escapes and UTF-8 before parsing fields.
  } catch {
    return null;
  }
  const fields = new Map<string, string>();
  for (const [key, value] of searchParams) {
    if (!keys.includes(key) || fields.has(key)) return null;
    fields.set(key, value);
  }
  return fields;
}

function financialGet(keys: readonly string[], read: (id: string, account: LockedFinancialAccount, query: Query) => Promise<Response>) {
  return async (request: Request) => {
    const auth = await requireMobileBearer(request);
    if (auth.status === "rejected") return auth.response;
    const { requestId } = auth;
    try {
      const { userId, currency, ...preferences } = await loadAccountPreferences(auth.identity.userId);
      const setup = resolveAccountSetup(preferences);
      if (setup.setupStatus !== "COMPLETE") return apiError(requestId, "SETUP_REQUIRED");
      const query = parseQuery(request, keys);
      if (!query) return apiError(requestId, "INVALID_REQUEST");
      const localDate = getLocalDateInTimeZone(setup.timeZone);
      return await read(requestId, { userId, currency, timeZone: setup.timeZone, localDate, month: localDate.slice(0, 7) }, query);
    } catch (error) {
      return error instanceof AccountNotFoundError
        ? apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true })
        : apiError(requestId, "TEMPORARILY_UNAVAILABLE");
    }
  };
}

export function boundedFinancialGet(
  keys: readonly string[],
  read: (id: string, tx: MobileTransaction, account: LockedFinancialAccount, query: Query) => Promise<Response>,
) {
  return async (request: Request) => {
    const auth = await requireMobileBearer(request);
    if (auth.status === "rejected") return auth.response;
    const { requestId } = auth;
    const query = parseQuery(request, keys);
    if (!query) return apiError(requestId, "INVALID_REQUEST");
    const result = await readMobileFinanceWithAccount(auth.identity, auth.accessDigest, async (tx, account) => ({
      status: "read" as const,
      response: await read(requestId, tx, account, query),
    }));
    switch (result.status) {
      case "read": return result.response;
      case "invalid_credential": return apiError(requestId, "UNAUTHENTICATED", { bearerChallenge: true });
      case "setup_required": return apiError(requestId, "SETUP_REQUIRED");
      default: return apiError(requestId, "TEMPORARILY_UNAVAILABLE");
    }
  };
}

function queryType(query: Query): TransactionFilters["type"] | null {
  const type = query.get("type");
  return type === undefined || type === "INCOME" || type === "EXPENSE" ? type : null;
}

export const dashboardGet = financialGet([], async (id, { userId, currency, localDate, month }) => {
  const { income, expense, net } = await readMonthlyActuals(userId, month);
  return apiData(id, {
    month, localDate, currency,
    actualIncome: income.toFixed(2), actualExpense: expense.toFixed(2), netLeft: net.toFixed(2),
  });
});

export const categoriesGet = financialGet(["type", "includeArchived"], async (id, { userId }, query) => {
  const type = queryType(query);
  const flag = query.get("includeArchived");
  if (type === null || (flag !== undefined && flag !== "true" && flag !== "false")) return apiError(id, "INVALID_REQUEST");
  return apiData(id, { items: await readCategoryReferences(userId, { type, includeArchived: flag === "true" }) });
});

function validId(value: string | undefined) {
  return value === undefined || (value.length > 0 && value.length <= 256 && value === value.trim() && !/[\x00-\x1f\x7f]/.test(value));
}

export const transactionsGet = financialGet(
  ["month", "type", "categoryId", "subcategoryId", "withoutSubcategory", "limit", "cursor"],
  async (id, account, query) => {
    const type = queryType(query);
    const rawLimit = query.get("limit");
    if (type === null || (rawLimit !== undefined && !/^(?:[1-9]\d?|100)$/.test(rawLimit))) return apiError(id, "INVALID_REQUEST");
    const month = query.get("month") ?? account.month;
    const categoryId = query.get("categoryId");
    const subcategoryId = query.get("subcategoryId");
    const rawWithoutSubcategory = query.get("withoutSubcategory");
    if (rawWithoutSubcategory !== undefined && (rawWithoutSubcategory !== "true" || subcategoryId !== undefined)) {
      return apiError(id, "INVALID_REQUEST");
    }
    const withoutSubcategory: true | undefined = rawWithoutSubcategory === "true" ? true : undefined;
    const cursor = query.get("cursor");
    const limit = rawLimit === undefined ? 25 : Number(rawLimit);
    const key = readTransactionCursorKey();
    const scope = { userId: account.userId, month, type, categoryId, subcategoryId, withoutSubcategory, limit };
    if (!key) return apiError(id, "INTERNAL_ERROR");
    const after = cursor === undefined ? null : decodeTransactionCursor(key, scope, cursor);
    if (cursor !== undefined && (!query.has("month") || !after)) return apiError(id, "INVALID_CURSOR");

    const fieldErrors: Record<string, string[]> = {};
    if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) fieldErrors.month = ["Use a valid YYYY-MM month."];
    if (!validId(categoryId)) fieldErrors.categoryId = ["Choose a category valid for this filter."];
    if (!validId(subcategoryId)) fieldErrors.subcategoryId = ["Choose a subcategory valid for this filter."];
    if (Object.keys(fieldErrors).length) return apiError(id, "VALIDATION_FAILED", { fieldErrors });
    const ownershipErrors = await readTransactionFilterErrors(account.userId, scope);
    if (Object.keys(ownershipErrors).length) return apiError(id, "VALIDATION_FAILED", { fieldErrors: ownershipErrors });

    const rows = await readTransactions(account.userId, scope, { take: limit + 1, after });
    return apiData(id, {
      month,
      currency: account.currency,
      items: rows.slice(0, limit).map(({ id, type, amount, localDate, category, subcategory, source, note }) =>
        ({ id, type, amount: amount.toFixed(2), localDate, category, subcategory, source, note })),
      nextCursor: rows.length > limit ? encodeTransactionCursor(key, scope, rows[limit - 1]) : null,
    });
  },
);
