import "server-only";

import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import { isCompletedAdjustmentMonth, type ParsedBalanceAdjustmentInput } from "@/lib/validators/balance-adjustment";
import { financialRecordId, recordRevision, type FinanceStore } from "./finance-mutation-store";

type AdjustmentRow = {
  id: string;
  amount: string;
  effectiveMonth: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

function revision(row: AdjustmentRow) {
  return recordRevision([row.id, row.amount, row.effectiveMonth, row.note, row.updatedAt]);
}

export async function readBalanceAdjustments(store: FinanceStore, userId: string) {
  const { rows } = await store.query<AdjustmentRow>("listBalanceAdjustments", [userId]);
  return rows.map((row) => ({ ...row, revision: revision(row) }));
}

export function normalizedAdjustmentValues(input: ParsedBalanceAdjustmentInput) {
  return [input.amount.toFixed(2), input.effectiveMonth, input.note ?? null] as const;
}

async function checkRevision(store: FinanceStore, userId: string, record: { id: string; revision: string }) {
  const { rows: [current] } = await store.query<AdjustmentRow>("lockBalanceAdjustment", [userId, record.id]);
  if (!current) return { status: "missing" as const };
  if (revision(current) !== record.revision) return { status: "stale" as const };
}

export async function saveBalanceAdjustmentRecord(
  store: FinanceStore, userId: string, input: ParsedBalanceAdjustmentInput, record?: { id: string; revision: string },
) {
  if (record) {
    const failure = await checkRevision(store, userId, record);
    if (failure) return failure;
  }
  const { rows: [clock] } = await store.query<{ timeZone: string; now: Date }>("readBalanceAdjustmentClock", [userId]);
  if (!clock?.timeZone) return { status: "setup_required" as const };
  const localDate = getLocalDateInTimeZone(clock.timeZone, clock.now);
  if (!isCompletedAdjustmentMonth(input.effectiveMonth, localDate)) return { status: "invalid_month" as const };
  const id = record?.id ?? financialRecordId();
  const result = await store.query(record ? "updateBalanceAdjustment" : "insertBalanceAdjustment",
    [userId, id, ...normalizedAdjustmentValues(input)]);
  if (result.rowCount !== 1) throw new Error("Unexpected balance adjustment save count");
  return { status: "saved" as const, id };
}

export async function deleteBalanceAdjustmentRecord(store: FinanceStore, userId: string, record: { id: string; revision: string }) {
  const failure = await checkRevision(store, userId, record);
  if (failure) return failure;
  const result = await store.query("deleteBalanceAdjustment", [userId, record.id]);
  if (result.rowCount !== 1) throw new Error("Unexpected balance adjustment delete count");
  return { status: "saved" as const, id: record.id };
}
