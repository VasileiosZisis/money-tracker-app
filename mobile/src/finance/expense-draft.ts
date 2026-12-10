import type { ExpenseInput } from "@/auth/account-api";

export type ExpenseDraft = {
  amount: string; localDate?: string; categoryId: string; subcategoryId: string | null; source: string; note: string;
};

export const emptyExpense: ExpenseDraft = { amount: "", categoryId: "", subcategoryId: null, source: "", note: "" };
export type ExpenseErrors = Partial<Record<keyof ExpenseDraft, string>>;

export function createExpenseRecovery(scopeCache: object | undefined) {
  let draft: ExpenseDraft | undefined;
  return {
    read: () => draft,
    write: (value?: ExpenseDraft) => { if (scopeCache) draft = value; },
  };
}

export function prepareExpense(draft: ExpenseDraft, accountDate: string): { input: ExpenseInput; errors: ExpenseErrors } {
  const entered = draft.amount.trim().replace(",", ".");
  const localDate = (draft.localDate ?? accountDate).trim();
  const errors: ExpenseErrors = {};
  const [whole, fraction = ""] = entered.split(".");
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(entered) || !/[1-9]/.test(entered)) {
    errors.amount = "Enter an amount above zero, with up to two decimals.";
  }
  const date = new Date(localDate + "T00:00:00Z");
  if (!/^(?!00\d\d)\d{4}-\d{2}-\d{2}$/.test(localDate) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== localDate) {
    errors.localDate = "Enter a valid date in YYYY-MM-DD format.";
  }
  if (!draft.categoryId) errors.categoryId = "Choose an expense category.";
  return {
    input: { type: "EXPENSE", amount: whole + "." + fraction.padEnd(2, "0"), localDate,
      categoryId: draft.categoryId, subcategoryId: draft.subcategoryId,
      source: draft.source.trim() || null, note: draft.note.trim() || null },
    errors,
  };
}
