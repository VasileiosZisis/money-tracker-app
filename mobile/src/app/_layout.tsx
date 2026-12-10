import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";

import { AccountGateProvider, useConfiguredAccountGate } from "@/auth/account-gate";
import { ControlFocusProvider } from "@/components/native-ui";
import { designPreviewEnabled } from "@/design-preview/enabled";
import { AppearanceProvider, useAppearance } from "@/theme/appearance";

function RootStack() {
  const { dark, palette } = useAppearance();
  const gate = useConfiguredAccountGate();
  const canRead = !!gate?.session.getFinancialScope();

  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack screenOptions={{ contentStyle: { backgroundColor: palette.background }, animation: "none" }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Protected guard={canRead}>
          <Stack.Screen name="(finance)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={designPreviewEnabled}>
          <Stack.Screen name="design-preview" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return <AppearanceProvider>
    <ControlFocusProvider>
      {designPreviewEnabled ? <RootStack /> : <AccountGateProvider><RootStack /></AccountGateProvider>}
    </ControlFocusProvider>
  </AppearanceProvider>;
}
