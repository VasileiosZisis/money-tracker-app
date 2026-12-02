import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";

import { AccountGateProvider, useConfiguredAccountGate } from "@/auth/account-gate";
import { colors } from "@/theme/colors";

function RootStack() {
  const theme = useColorScheme() === "dark" ? "dark" : "light";
  const gate = useConfiguredAccountGate();
  const canRead = !!gate?.session.getFinancialScope();

  return (
    <>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors[theme].background } }}>
        <Stack.Protected guard={!canRead}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={canRead}>
          <Stack.Screen name="(finance)" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return <AccountGateProvider><RootStack /></AccountGateProvider>;
}
