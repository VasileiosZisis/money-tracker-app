import type { ExpenseInput, TransactionType } from "@/auth/account-api";
import type { HistoryView } from "./finance-context";

export type ExpenseDraft = {
  type?: TransactionType; amount: string; localDate?: string; categoryId: string; subcategoryId: string | null; source: string; note: string;
};

export const emptyExpense: ExpenseDraft = { amount: "", categoryId: "", subcategoryId: null, source: "", note: "" };
export type ExpenseErrors = Partial<Record<keyof ExpenseDraft, string>>;

export function matchesHistoryView(input: ExpenseInput, view: HistoryView) {
  return input.localDate.startsWith(view.month + "-") && (!view.type || view.type === input.type) &&
    (!view.categoryId || view.categoryId === input.categoryId) && (!view.subcategoryId || view.subcategoryId === input.subcategoryId) &&
    (!view.withoutSubcategory || input.subcategoryId === null);
}

export function createExpenseRecovery(scopeCache: object | undefined) {
  let draft: ExpenseDraft | undefined;
  return {
    read: () => draft,
    write: (value?: ExpenseDraft) => { if (scopeCache) draft = value; },
  };
}

export function expenseErrorsAfterEdit(errors: ExpenseErrors, field: keyof ExpenseDraft, value: ExpenseDraft[keyof ExpenseDraft]) {
  const next = { ...errors };
  delete next[field];
  if (field === "amount" && errors.amount && typeof value === "string") {
    const invalid = amountError(normalizeAmountEntry(value));
    if (invalid) next.amount = invalid;
  }
  if (field === "type") delete next.categoryId;
  if (field === "type" || field === "categoryId") delete next.subcategoryId;
  return next;
}

function amountError(entered: string) {
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(entered) || !/[1-9]/.test(entered)) {
    return "Enter an amount above zero, with up to two decimals.";
  }
}

export function prepareExpense(draft: ExpenseDraft, accountDate: string): { input: ExpenseInput; errors: ExpenseErrors } {
  const entered = normalizeAmountEntry(draft.amount);
  const localDate = (draft.localDate ?? accountDate).trim();
  const errors: ExpenseErrors = {};
  const [whole, fraction = ""] = entered.split(".");
  const invalidAmount = amountError(entered);
  if (invalidAmount) errors.amount = invalidAmount;
  const date = new Date(localDate + "T00:00:00Z");
  if (!/^(?!00\d\d)\d{4}-\d{2}-\d{2}$/.test(localDate) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== localDate) {
    errors.localDate = "Enter a valid date in YYYY-MM-DD format.";
  }
  if (!draft.categoryId) errors.categoryId = draft.type === "INCOME" ? "Choose an income category." : "Choose an expense category.";
  if (draft.source.trim().length > 120) errors.source = "Source must be at most 120 characters.";
  if (draft.note.trim().length > 500) errors.note = "Note must be at most 500 characters.";
  return {
    input: { type: draft.type ?? "EXPENSE", amount: whole + "." + fraction.padEnd(2, "0"), localDate,
      categoryId: draft.categoryId, subcategoryId: draft.subcategoryId,
      source: draft.source.trim() || null, note: draft.note.trim() || null },
    errors,
  };
}

function normalizeAmountEntry(value: string) {
  const digits = new Intl.NumberFormat(undefined, { useGrouping: false });
  const decimal = digits.formatToParts(1.1).find(({ type }) => type === "decimal")?.value;
  const localDigits = new Map(Array.from({ length: 10 }, (_, digit) => [digits.format(digit), String(digit)]));
  return [...value.trim()].map((character) =>
    character === decimal || character === "," ? "." : localDigits.get(character) ?? character).join("");
}
