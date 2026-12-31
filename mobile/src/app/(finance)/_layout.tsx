import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router/stack";
import { useMemo } from "react";

import { useConfiguredAccountGate } from "@/auth/account-gate";
import { FinanceContext, type HistoryView } from "@/finance/finance-context";
import { createExpenseRecovery } from "@/finance/expense-draft";
import { SuccessNoticeProvider } from "@/finance/success-notice-provider";
import { useAppearance } from "@/theme/appearance";

export const unstable_settings = { anchor: "(workspaces)" };

export default function FinancialLayout() {
  const gate = useConfiguredAccountGate();
  const scope = gate?.session.getFinancialScope();
  const account = scope?.account;
  const { palette, fontsLoaded } = useAppearance();
  const cache = scope?.cache;
  const entryRecovery = useMemo(() => createExpenseRecovery(cache), [cache]);
  // Each account cache owns its retained workspace context.
  const historyViewRef = useMemo(() => ({ cache, current: null as HistoryView | null }), [cache]);
  const historyDrillRef = useMemo(() => ({ cache, current: null as HistoryView | null }), [cache]);
  const planningDrillRef = useMemo(() => ({ cache, current: null as string | null }), [cache]);
  if (!scope || !account?.localDate || !account.currentMonth) return null;

  return (
    <QueryClientProvider client={scope.cache}>
      <FinanceContext.Provider value={{ scope, account: { ...account, localDate: account.localDate, currentMonth: account.currentMonth }, palette, fontsLoaded,
        recovering: gate?.state.busy ?? false, entryRecovery, historyViewRef, historyDrillRef, planningDrillRef,
        retryAccount: () => { void gate?.session.revalidate(true); } }}>
        <SuccessNoticeProvider session={scope.cache} enabled={scope.ready}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }}>
            <Stack.Screen name="(workspaces)" />
            <Stack.Screen name="csv-import" options={{ gestureEnabled: false }} />
            <Stack.Screen name="add-expense" options={{ animation: "none", gestureEnabled: false }} />
            <Stack.Screen name="transaction-detail" />
            <Stack.Screen name="edit-transaction" options={{ animation: "none", gestureEnabled: false }} />
            <Stack.Screen name="manage-categories" />
            <Stack.Screen name="category-editor" options={{ animation: "none", gestureEnabled: false }} />
            <Stack.Screen name="balance-adjustments" />
            <Stack.Screen name="plan-detail" />
            <Stack.Screen name="plan-transaction-recovery" />
            <Stack.Screen name="plan-editor" options={{ animation: "none", gestureEnabled: false }} />
            <Stack.Screen name="balance-adjustment-editor" options={{ animation: "none", gestureEnabled: false }} />
          </Stack>
        </SuccessNoticeProvider>
      </FinanceContext.Provider>
    </QueryClientProvider>
  );
}
