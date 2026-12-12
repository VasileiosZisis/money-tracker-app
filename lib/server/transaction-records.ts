import "server-only";

import { db } from "@/lib/db";
import type { TransactionInput } from "@/lib/validators/transaction";
import { financialRecordId, recordRevision, type FinanceStore } from "./finance-mutation-store";
import { webTransactionListStatement } from "./finance-mutation-statements";
import { transactionMonthDates, type TransactionFilters } from "./financial-reads";
import { transactionCreateValues, validateTransactionClassification, type TransactionClassificationError } from "./transaction-create";

type PaymentSource = "GENERATED" | "LINKED" | null;

type RecordRow = {
  id: string;
  type: TransactionInput["type"];
  amount: string;
  localDate: string;
  updatedAt: Date | string;
  categoryId: string;
  categoryName: string;
  categoryType: TransactionInput["type"];
  categoryArchived: boolean;
  subcategoryId: string | null;
  subcategoryName: string | null;
  source: string | null;
  note: string | null;
  billOccurrenceId: string | null;
  billMonth: string | null;
  billName: string | null;
  billPaymentSource: PaymentSource;
  incomeOccurrenceId: string | null;
  incomeMonth: string | null;
  incomeName: string | null;
  incomePaymentSource: PaymentSource;
};

export type TransactionRecordResult =
  | { status: "saved"; id: string }
  | { status: "missing" | "stale" }
  | { status: "invalid_classification"; error: TransactionClassificationError };

function transactionRevision(row: Pick<RecordRow,
  "id" | "updatedAt" | "type" | "amount" | "localDate" | "categoryId" | "subcategoryId" | "source" | "note">) {
  return recordRevision([
    row.id, new Date(row.updatedAt).toISOString(), row.type, row.amount, row.localDate,
    row.categoryId, row.subcategoryId, row.source, row.note,
  ]);
}

function transactionDetail(row: RecordRow) {
  const planned = [
    { type: "BILL" as const, id: row.billOccurrenceId, name: row.billName, month: row.billMonth, paymentSource: row.billPaymentSource },
    { type: "INCOME" as const, id: row.incomeOccurrenceId, name: row.incomeName, month: row.incomeMonth, paymentSource: row.incomePaymentSource },
  ].flatMap(({ type, id, name, month, paymentSource }) => id && name && month ? [{ type, id, name, month, paymentSource }] : []);
  const revision = transactionRevision(row);
  return {
    id: row.id, type: row.type, amount: row.amount, localDate: row.localDate,
    source: row.source, note: row.note, revision, planned, deletionRevision: recordRevision([revision, planned]),
    category: { id: row.categoryId, name: row.categoryName, type: row.categoryType, isArchived: row.categoryArchived },
    subcategory: row.subcategoryId && row.subcategoryName ? { id: row.subcategoryId, name: row.subcategoryName } : null,
  };
}

export async function readOwnedTransactionDetail(store: FinanceStore, userId: string, id: string, lock = false) {
  const { rows: [row] } = await store.query<RecordRow>(
    lock ? "lockOwnedTransactionDetail" : "readOwnedTransactionDetail", [userId, id],
  );
  return row ? transactionDetail(row) : undefined;
}

export async function readWebTransactionList(userId: string, filters: TransactionFilters) {
  const { gte, lt, lte } = transactionMonthDates(filters.month);
  const rows = await db.$queryRawUnsafe<RecordRow[]>(webTransactionListStatement,
    userId, gte, lt ?? null, lte ?? null, filters.type ?? null, filters.categoryId ?? null, filters.subcategoryId ?? null);
  return rows.map(transactionDetail);
}

export function normalizedTransactionValues(input: TransactionInput) {
  const values = transactionCreateValues(input);
  return [
    values.type, values.amount.toFixed(2), values.localDate, values.categoryId, values.subcategoryId, values.source, values.note,
  ] as const;
}

async function checkClassification(
  store: FinanceStore, userId: string, input: TransactionInput, keepArchivedId?: string, requireActive = true,
) {
  const { rows: [category] } = await store.query<{ type: TransactionInput["type"]; isArchived: boolean }>(
    "lockOwnedCategoryType", [userId, input.categoryId],
  );
  if (requireActive && category?.isArchived && input.categoryId !== keepArchivedId) {
    return { field: "categoryId", message: "Choose an active category." } as const;
  }
  return validateTransactionClassification(input, async () => category?.type,
    async () => (await store.query("lockOwnedSubcategory", [userId, input.categoryId, input.subcategoryId ?? null])).rows.length === 1);
}

export async function saveTransactionRecord(
  store: FinanceStore, userId: string, input: TransactionInput,
  options: { id?: string; revision?: string; legacyWeb?: boolean } = {},
): Promise<TransactionRecordResult> {
  const existing = options.id && await readOwnedTransactionDetail(store, userId, options.id, true);
  if (options.id && !existing) return { status: "missing" };
  if (options.revision && existing && existing.revision !== options.revision) return { status: "stale" };
  if (existing && existing.type !== input.type && existing.planned.length > 0) {
    return { status: "invalid_classification", error: { field: "type", message: "The type cannot change while this transaction is associated with a planned occurrence." } };
  }
  let error = await checkClassification(store, userId, input, existing ? existing.category.id : undefined, !options.legacyWeb);
  if (options.legacyWeb && error?.field === "subcategoryId" && existing &&
    existing.category.id !== input.categoryId && existing.subcategory?.id === input.subcategoryId) {
    input = { ...input, subcategoryId: undefined };
    error = null;
  }
  if (error) return { status: "invalid_classification", error };
  const id = options.id ?? financialRecordId();
  const write = await store.query(options.id ? "updateOwnedTransaction" : "insertFinancialTransaction",
    [id, userId, ...normalizedTransactionValues(input)]);
  if (write.rowCount !== 1) throw new Error("Unexpected transaction write count");
  return { status: "saved", id };
}

export async function deleteTransactionRecord(
  store: FinanceStore, userId: string, id: string, deletionRevision: string,
): Promise<TransactionRecordResult> {
  const existing = await readOwnedTransactionDetail(store, userId, id, true);
  if (!existing) return { status: "missing" };
  if (existing.deletionRevision !== deletionRevision) return { status: "stale" };
  if ((await store.query("deleteOwnedTransaction", [id, userId])).rowCount !== 1) {
    throw new Error("Unexpected transaction delete count");
  }
  return { status: "saved", id };
}
