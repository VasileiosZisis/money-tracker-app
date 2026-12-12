"use server";

import { z } from "zod";

import {
  actionError,
  actionSuccess,
  actionSuccessWithData,
  type ActionResult,
  type ActionResultWithData,
} from "@/lib/actions/result";
import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import { getUserIdOrThrow } from "@/lib/auth/session";
import { readCategoryReferences, readTransactions } from "@/lib/server/financial-reads";
import { revalidateTransactionPaths } from "@/lib/server/revalidate-transaction-paths";
import { deleteTransactionRecord, saveTransactionRecord, transactionRevision, type TransactionRecordResult } from "@/lib/server/transaction-records";
import { requireWebFinanceAccount, WebFinanceSetupRequired, withWebFinanceStore } from "@/lib/server/web-finance-store";
import { recordRevisionSchema } from "@/lib/validators/mobile-finance";
import { transactionInputSchema, transactionTypeSchema } from "@/lib/validators/transaction";
import { subcategoryIdSchema } from "@/lib/validators/subcategory";

const listTransactionsParamsSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  type: transactionTypeSchema.optional(),
  categoryId: z.string().trim().min(1).optional(),
  subcategoryId: subcategoryIdSchema.optional(),
});

const transactionIdSchema = z.string().trim().min(1, "Invalid transaction id.");

type TransactionWriteResult = ActionResultWithData<{ id: string }>;
export async function listTransactions(params: {
  month: string;
  type?: "INCOME" | "EXPENSE";
  categoryId?: string;
  subcategoryId?: string;
}) {
  const { userId } = await requireWebFinanceAccount();
  const parsed = listTransactionsParamsSchema.parse(params);
  const transactions = await readTransactions(userId, parsed);

  return transactions.map((transaction) => ({
    id: transaction.id,
    type: transaction.type,
    amount: transaction.amount.toString(),
    localDate: transaction.localDate,
    categoryId: transaction.categoryId,
    subcategoryId: transaction.subcategoryId,
    source: transaction.source,
    note: transaction.note,
    revision: transactionRevision({ ...transaction, amount: transaction.amount.toFixed(2) }),
    category: {
      id: transaction.category.id,
      name: transaction.category.name,
      type: transaction.category.type,
      isArchived: transaction.category.isArchived,
    },
    subcategory: transaction.subcategory,
  }));
}

export async function getTransactionFormMeta() {
  const { userId, currency, timeZone } = await requireWebFinanceAccount();
  const categories = await readCategoryReferences(userId, { includeArchived: true });
  const currentLocalDate = getLocalDateInTimeZone(timeZone);

  return {
    categories,
    currency,
    currentLocalDate,
    currentMonth: currentLocalDate.slice(0, 7),
  };
}

type TransactionFields = {
  type: "INCOME" | "EXPENSE";
  amount: string | number;
  localDate: string;
  categoryId: string;
  subcategoryId?: string;
  source?: string;
  note?: string;
};

function errorForTransaction(result: Exclude<TransactionRecordResult, { status: "saved" }>) {
  if (result.status === "invalid_classification") return result.error.message;
  if (result.status === "stale") return "The transaction changed while you were editing it. Refresh and try again.";
  return "Transaction not found.";
}

export async function createTransaction(input: TransactionFields): Promise<TransactionWriteResult> {
  const userId = await getUserIdOrThrow();
  const parsed = transactionInputSchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid transaction input.");
  try {
    const result = await withWebFinanceStore(userId, (store) => saveTransactionRecord(store, userId, parsed.data, { legacyWeb: true }));
    if (result.status !== "saved") return actionError(errorForTransaction(result));
    revalidateTransactionPaths();
    return actionSuccessWithData({ id: result.id });
  } catch (error) {
    return actionError(error instanceof WebFinanceSetupRequired ? error.message : "Could not save transaction. Please try again.");
  }
}

export async function updateTransaction(id: string, input: TransactionFields, revision?: string): Promise<TransactionWriteResult> {
  const userId = await getUserIdOrThrow();
  const parsedId = transactionIdSchema.safeParse(id);
  const parsed = transactionInputSchema.safeParse(input);
  if (!parsedId.success) return actionError(parsedId.error.issues[0]?.message ?? "Invalid transaction id.");
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid transaction input.");
  if (revision !== undefined && !recordRevisionSchema.safeParse(revision).success) {
    return actionError(errorForTransaction({ status: "stale" }));
  }
  try {
    const result = await withWebFinanceStore(userId, (store) =>
      saveTransactionRecord(store, userId, parsed.data, { id: parsedId.data, revision, legacyWeb: true }));
    if (result.status !== "saved") return actionError(errorForTransaction(result));
    revalidateTransactionPaths(true);
    return actionSuccessWithData({ id: result.id });
  } catch (error) {
    return actionError(error instanceof WebFinanceSetupRequired ? error.message : "Could not save transaction. Please try again.");
  }
}

export async function deleteTransaction(id: string, revision?: string): Promise<ActionResult> {
  const userId = await getUserIdOrThrow();
  const parsedId = transactionIdSchema.safeParse(id);
  if (!parsedId.success) return actionError(parsedId.error.issues[0]?.message ?? "Invalid transaction id.");
  if (revision !== undefined && !recordRevisionSchema.safeParse(revision).success) {
    return actionError(errorForTransaction({ status: "stale" }));
  }
  try {
    const result = await withWebFinanceStore(userId, (store) => deleteTransactionRecord(store, userId, parsedId.data, revision));
    if (result.status !== "saved") return actionError(errorForTransaction(result));
    revalidateTransactionPaths(true);
    return actionSuccess();
  } catch (error) {
    return actionError(error instanceof WebFinanceSetupRequired ? error.message : "Could not delete transaction. Please try again.");
  }
}
