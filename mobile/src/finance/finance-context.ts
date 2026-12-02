import { createContext, useContext } from "react";

import type { AccountPreferences } from "@/auth/account-api";
import type { FinancialScope } from "@/auth/account-session";
import type { colors } from "@/theme/colors";

export type Palette = typeof colors.light | typeof colors.dark;
export const FinanceContext = createContext<{
  scope: FinancialScope;
  account: AccountPreferences & { currentMonth: string; localDate: string };
  palette: Palette;
  fontsLoaded: boolean;
  recovering: boolean;
  retryAccount(): void;
} | null>(null);

export function useFinance() {
  const context = useContext(FinanceContext);
  if (!context) throw new Error("Financial session unavailable.");
  return context;
}
