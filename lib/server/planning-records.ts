import "server-only";

import { getDaysInFinancialMonth, getMonthRange } from "@/lib/dates/month";
import {
  getGeneratedTransactionMetadata, getPlanDefaultActualDate, getPlanMonthlyStatus, getPlanScheduledDate,
} from "@/lib/planned-items";
import type { PlanningMutation, PlanType } from "@/lib/validators/planning";
import type { TransactionInput } from "@/lib/validators/transaction";
import type { MobileParameter } from "@/lib/auth/mobile/mobile-transaction";
import { decodePlanCandidateCursor, encodePlanCandidateCursor, type CandidatePosition } from "./plan-candidate-cursor";
import { financialRecordId, recordRevision, type FinanceStatement, type FinanceStore } from "./finance-mutation-store";
import { normalizedTransactionValues } from "./transaction-records";
import { validateTransactionClassification } from "./transaction-create";

type TemplateRow = {
  id: string; type: PlanType; name: string; amount: string; day: number; isActive: boolean;
  categoryId: string; subcategoryId: string | null; categoryName: string; subcategoryName: string | null;
  categoryArchived: boolean; source: string | null; note: string | null; fingerprint: string;
};
type ManagedRow = TemplateRow & { historyFingerprint: string | null; occurrenceCount: number; snapshot: string };
type MonthlyRow = TemplateRow & {
  occurrenceStatus: "SKIPPED" | "PAID" | "RECEIVED" | null;
  occurrenceFingerprint: string | null;
  occurrence: null | {
    id: string; origin: "GENERATED" | "LINKED" | null; recordedDate: string | null;
    transaction: null | { id: string; amount: string; localDate: string; category: string | null;
      subcategory: string | null; source: string | null; note: string | null };
  };
};
type CandidateRow = {
  id: string; localDate: string; amount: string; category: string; subcategory: string | null; source: string | null;
  createdAt: string; sameCategory: boolean; sameSubcategory: boolean; sameAmount: boolean; fingerprint: string;
};

const pageSize = 50;
const transactionType = (type: PlanType): TransactionInput["type"] => type === "BILL" ? "EXPENSE" : "INCOME";

export function planTemplateRevision(type: PlanType, id: string, fingerprint: string) {
  return recordRevision([type, id, fingerprint]);
}

export function planMonthRevision(type: PlanType, id: string, month: string, fingerprint: string, occurrence: string | null) {
  return recordRevision([planTemplateRevision(type, id, fingerprint), month, occurrence]);
}

export function planCandidateRevision(fingerprint: string) {
  return recordRevision([fingerprint]);
}

function template(row: TemplateRow) {
  const { type, id, name, amount, day, isActive, categoryId, subcategoryId, source, note } = row;
  return { type, id, name, amount, day, isActive, source, note,
    category: { id: categoryId, name: row.categoryName, type: transactionType(type), isArchived: row.categoryArchived },
    subcategory: subcategoryId && row.subcategoryName ? { id: subcategoryId, name: row.subcategoryName } : null,
    revision: planTemplateRevision(type, id, row.fingerprint),
  };
}

function managed(row: ManagedRow) {
  const item = template(row);
  return { ...item, occurrenceCount: row.occurrenceCount, lifecycleRevision: recordRevision([item.revision, row.historyFingerprint]) };
}

function monthly(row: MonthlyRow, month: string, localDate: string) {
  const { occurrence, occurrenceStatus } = row;
  // A handled occurrence whose actual is unavailable must never look unhandled.
  const available = !occurrence || occurrenceStatus === "SKIPPED" || !!occurrence.transaction;
  return {
    ...template(row), month, occurrence,
    status: available ? getPlanMonthlyStatus(month, localDate, row.day, occurrenceStatus) : "unavailable" as const,
    scheduledDate: getPlanScheduledDate(month, row.day),
    defaultActualDate: getPlanDefaultActualDate(month, localDate, row.day),
    monthRevision: planMonthRevision(row.type, row.id, month, row.fingerprint, row.occurrenceFingerprint),
    canHandle: available && row.isActive && (!occurrence || occurrenceStatus === "SKIPPED"),
    canUndo: available && !!occurrence,
  };
}

function candidate(row: CandidateRow) {
  const { id, localDate, amount, category, subcategory, source, sameCategory, sameSubcategory, sameAmount } = row;
  return { id, localDate, amount, category, subcategory, source, sameCategory, sameSubcategory, sameAmount,
    revision: planCandidateRevision(row.fingerprint) };
}

function toPage<T, Item>(rows: T[], page: number, convert: (row: T) => Item) {
  return { items: rows.slice(0, pageSize).map(convert), nextPage: rows.length > pageSize ? page + 1 : null };
}

export async function readPlanningTemplates(store: FinanceStore, userId: string, options: {
  type?: PlanType; id?: string; active?: boolean; page?: number;
} = {}) {
  const { type, id, active, page } = options;
  const { rows } = await store.query<ManagedRow>("planTemplates", [
    userId, type ?? null, id ?? null, active === undefined ? null : String(active),
    id ? 1 : page === undefined ? null : pageSize + 1, (page ?? 0) * pageSize,
  ]);
  const revision = recordRevision([userId, type, active, rows[0]?.snapshot ?? null]);
  return { ...(page === undefined ? { items: rows.map(managed), nextPage: null } : toPage(rows, page, managed)),
    snapshotRevision: revision };
}

export async function readPlanningMonth(store: FinanceStore, userId: string, month: string, localDate: string, options: {
  type?: PlanType; showHandled: boolean; page: number;
}) {
  const { rows: [snapshot] } = await store.query<{ items: MonthlyRow[]; pendingBills: string; pendingIncome: string; snapshot: string }>(
    "planMonthly", [userId, month, options.type ?? null, String(options.showHandled),
      pageSize + 1, options.page * pageSize, localDate.slice(0, 7)],
  );
  return { ...toPage(snapshot.items, options.page, (row) => monthly(row, month, localDate)),
    pendingBills: snapshot.pendingBills, pendingIncome: snapshot.pendingIncome,
    snapshotRevision: recordRevision([userId, month, localDate, options.type, options.showHandled, snapshot.snapshot]) };
}

async function monthlyRow(store: FinanceStore, userId: string, type: PlanType, id: string, month: string) {
  return (await store.query<MonthlyRow>("planMonthlyDetail", [userId, month, type, id])).rows[0];
}

export async function readPlanningItem(store: FinanceStore, userId: string, type: PlanType, id: string, month: string, localDate: string) {
  const row = await monthlyRow(store, userId, type, id, month);
  return row && (row.isActive || row.occurrence) ? monthly(row, month, localDate) : null;
}

async function readCandidateRows(store: FinanceStore, userId: string, row: TemplateRow, month: string, position?: CandidatePosition, id?: string) {
  const { start } = getMonthRange(month);
  return (await store.query<CandidateRow>("planCandidates", [
    userId, transactionType(row.type), start, month + "-" + getDaysInFinancialMonth(month),
    row.categoryId, row.subcategoryId, row.amount, id ?? null, id ? 1 : pageSize + 1,
    ...(position ? [String(position[0]), String(position[1]), String(position[2]), position[3], position[4], position[5]]
      : [null, null, null, null, null, null]),
  ])).rows;
}

export async function readPlanningCandidates(store: FinanceStore, userId: string, type: PlanType, id: string, month: string,
  localDate: string, revision: string, cursorKey: Buffer, cursor?: string) {
  const row = await monthlyRow(store, userId, type, id, month);
  if (!row) return { status: "missing" as const };
  const item = monthly(row, month, localDate);
  if (item.monthRevision !== revision || !item.canHandle) return { status: "stale" as const };
  const scope = [userId, type, id, month, revision];
  const position = cursor ? decodePlanCandidateCursor(cursorKey, scope, cursor) : undefined;
  if (cursor && !position) return { status: "invalid_cursor" as const };
  const rows = await readCandidateRows(store, userId, row, month, position ?? undefined);
  const last = rows[pageSize - 1];
  return { status: "read" as const, items: rows.slice(0, pageSize).map(candidate),
    nextCursor: rows.length > pageSize ? encodePlanCandidateCursor(cursorKey, scope, [
      last.sameCategory, last.sameSubcategory, last.sameAmount, last.localDate, last.createdAt, last.id,
    ]) : null };

}

function planInputValues(input: Extract<PlanningMutation, { operation: "plan.create" }>["input"]) {
  return [input.name, input.amount.toFixed(2), input.day, input.categoryId, input.subcategoryId ?? null,
    input.source ?? null, input.note ?? null] as const;
}

export function normalizedPlanMutation(command: PlanningMutation) {
  const head = [command.type];
  if (command.operation === "plan.create") return [...head, ...planInputValues(command.input)];
  const target = [...head, command.id, command.revision];
  switch (command.operation) {
    case "plan.update": return [...target, ...planInputValues(command.input)];
    case "plan.lifecycle": return [...target, command.active];
    case "plan.delete": return target;
    case "plan.generate": return [...target, command.month, command.amount.toFixed(2), command.localDate, command.note ?? null];
    case "plan.link": return [...target, command.month, command.transactionId, command.candidateRevision];
    default: return [...target, command.month];
  }
}

async function writeOne(store: FinanceStore, statement: FinanceStatement, values: readonly MobileParameter[]) {
  const result = await store.query<{ id: string }>(statement, values);
  if (result.rowCount !== 1) throw new Error("Unexpected planned write count");
  return { status: "saved" as const, id: result.rows[0].id };
}

async function classify(store: FinanceStore, userId: string, type: PlanType,
  input: { categoryId: string; subcategoryId?: string }, keepArchivedId?: string) {
  const { rows: [category] } = await store.query<{ type: TransactionInput["type"]; isArchived: boolean }>(
    "lockOwnedCategoryType", [userId, input.categoryId],
  );
  if (category?.isArchived && input.categoryId !== keepArchivedId) {
    return { field: "categoryId", message: "Choose an active category." };
  }
  return validateTransactionClassification({ ...input, type: transactionType(type) }, async () => category?.type,
    async () => (await store.query("lockOwnedSubcategory", [userId, input.categoryId, input.subcategoryId ?? null])).rowCount === 1);
}

// Both transports acquire the account financial write lock before invoking this operation.
export async function applyPlanningMutation(store: FinanceStore, userId: string, command: PlanningMutation) {
  const { type, operation } = command;
  const suffix = type === "BILL" ? "Bill" : "Income";
  if (operation === "plan.create" || operation === "plan.update") {
    const row = operation === "plan.update"
      ? (await readPlanningTemplates(store, userId, { type, id: command.id })).items[0] : undefined;
    if (operation === "plan.update" && !row) return { status: "missing" as const };
    if (operation === "plan.update" && row?.revision !== command.revision) return { status: "stale" as const };
    const error = await classify(store, userId, type, command.input, row?.category.id);
    if (error) return { status: "invalid_classification" as const, error };
    return writeOne(store, operation === "plan.create" ? `createPlan${suffix}` : `updatePlan${suffix}`,
      [userId, row?.id ?? financialRecordId(), ...planInputValues(command.input)]);
  }
  if (operation === "plan.lifecycle" || operation === "plan.delete") {
    const row = (await readPlanningTemplates(store, userId, { type, id: command.id })).items[0];
    if (!row) return { status: "missing" as const };
    if (row.lifecycleRevision !== command.revision) return { status: "stale" as const };
    if (operation === "plan.delete") return writeOne(store, `deletePlan${suffix}`, [userId, row.id]);
    return writeOne(store, `activatePlan${suffix}`, [userId, row.id, String(command.active)]);
  }

  const row = await monthlyRow(store, userId, type, command.id, command.month);
  if (!row) return { status: "missing" as const };
  if (planMonthRevision(type, row.id, command.month, row.fingerprint, row.occurrenceFingerprint) !== command.revision) {
    return { status: "stale" as const };
  }
  const occurrence = row.occurrence;
  if (operation === "plan.undo") {
    if (!occurrence) return { status: "stale" as const };
    if (row.occurrenceStatus === "SKIPPED" || occurrence.origin === "LINKED") {
      return writeOne(store, `undoPlan${suffix}`, [userId, row.id, occurrence.id]);
    }
    if (!occurrence.transaction) return { status: "stale" as const };
    await writeOne(store, "deleteOwnedTransaction", [occurrence.transaction.id, userId]);
    return { status: "saved" as const, id: occurrence.id }; // The transaction FK cascades.
  }

  if (!row.isActive || (occurrence && row.occurrenceStatus !== "SKIPPED")) return { status: "stale" as const };
  const target = [userId, row.id, command.month, occurrence?.id ?? financialRecordId()];
  if (operation === "plan.skip") {
    if (occurrence) return { status: "saved" as const, id: occurrence.id };
    return writeOne(store, `skipPlan${suffix}`, target);
  }
  if (operation === "plan.link") {
    const [selected] = await readCandidateRows(store, userId, row, command.month, undefined, command.transactionId);
    if (!selected || planCandidateRevision(selected.fingerprint) !== command.candidateRevision) return { status: "stale" as const };
    return writeOne(store, `handlePlan${suffix}`, [...target, selected.id, selected.localDate, "LINKED"]);
  }
  const input = {
    type: transactionType(type), categoryId: row.categoryId, subcategoryId: row.subcategoryId ?? undefined,
    amount: command.amount, localDate: command.localDate, ...getGeneratedTransactionMetadata(row, command.note),
  };
  const error = await classify(store, userId, type, input, row.categoryId);
  if (error) return { status: "invalid_classification" as const, error };
  const transaction = await writeOne(store, "insertFinancialTransaction", [
    financialRecordId(), userId, ...normalizedTransactionValues({ ...input, source: input.source ?? undefined, note: input.note ?? undefined }),
  ]);
  return writeOne(store, `handlePlan${suffix}`, [...target, transaction.id, command.localDate, "GENERATED"]);
}
