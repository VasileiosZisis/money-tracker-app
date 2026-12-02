import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useConfiguredAccountGate } from "@/auth/account-gate";
import { AccountScreen } from "@/components/account-screen";
import { useFinance } from "@/finance/finance-context";

export default function AccountTab() {
  const gate = useConfiguredAccountGate();
  const { palette } = useFinance();
  if (!gate) return null;

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.background }}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <AccountScreen {...gate} palette={palette} />
      </ScrollView>
    </SafeAreaView>
  );
}
