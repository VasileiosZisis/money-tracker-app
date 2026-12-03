import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { NativeTabs } from "expo-router/native-tabs";
import { useColorScheme } from "react-native";

import { useConfiguredAccountGate } from "@/auth/account-gate";
import { FinanceContext } from "@/finance/finance-context";
import { colors } from "@/theme/colors";

export const unstable_settings = { anchor: "dashboard" };

export default function FinancialLayout() {
  const gate = useConfiguredAccountGate();
  const scope = gate?.session.getFinancialScope();
  const account = scope?.account;
  const palette = colors[useColorScheme() === "dark" ? "dark" : "light"];
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_600SemiBold, JetBrainsMono_500Medium });
  if (!scope || !account?.localDate || !account.currentMonth) return null;

  return (
    <QueryClientProvider client={scope.cache}>
      <FinanceContext.Provider value={{ scope, account: { ...account, localDate: account.localDate, currentMonth: account.currentMonth }, palette, fontsLoaded,
        recovering: gate?.state.busy ?? false, retryAccount: () => { void gate?.session.revalidate(true); } }}>
        <NativeTabs tintColor={palette.primary} backgroundColor={palette.card}>
          <NativeTabs.Trigger name="dashboard">
            <NativeTabs.Trigger.Icon sf="chart.bar" drawable="ic_menu_sort_by_size" />
            <NativeTabs.Trigger.Label>Dashboard</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="transactions">
            <NativeTabs.Trigger.Icon sf="list.bullet" drawable="ic_menu_agenda" />
            <NativeTabs.Trigger.Label>Transactions</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="add-expense">
            <NativeTabs.Trigger.Icon sf="plus.circle" drawable="ic_input_add" />
            <NativeTabs.Trigger.Label>Add Expense</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="account">
            <NativeTabs.Trigger.Icon sf="person.crop.circle" drawable="ic_menu_myplaces" />
            <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        </NativeTabs>
      </FinanceContext.Provider>
    </QueryClientProvider>
  );
}
