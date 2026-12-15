import { createContext, useContext, type RefObject } from "react";

import type { AccountPreferences, TransactionFilters } from "@/auth/account-api";
import type { FinancialScope } from "@/auth/account-session";
import type { ExpenseDraft } from "@/finance/expense-draft";
import type { colors } from "@/theme/colors";

export type Palette = typeof colors.light | typeof colors.dark;
export type HistoryView = Omit<TransactionFilters, "cursor" | "month"> & { month: string };
export const FinanceContext = createContext<{
  scope: FinancialScope;
  account: AccountPreferences & { currentMonth: string; localDate: string };
  palette: Palette;
  fontsLoaded: boolean;
  recovering: boolean;
  entryRecovery: { read: () => ExpenseDraft | undefined; write: (draft?: ExpenseDraft) => void };
  expenseNotice: string;
  historyViewRef: RefObject<HistoryView | null>;
  historyDrillRef: RefObject<HistoryView | null>;
  planningDrillRef: RefObject<string | null>;
  showExpenseNotice: (message: string) => void;
  retryAccount(): void;
} | null>(null);

export function useFinance() {
  const context = useContext(FinanceContext);
  if (!context) throw new Error("Financial session unavailable.");
  return context;
}
