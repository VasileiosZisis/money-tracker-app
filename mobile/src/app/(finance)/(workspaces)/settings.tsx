import { router } from "expo-router";
import { Alert } from "react-native";

import { useConfiguredAccountGate } from "@/auth/account-gate";
import { Action, Card, Content, Copy, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { useFinance } from "@/finance/finance-context";
import { FinancialSessionMessage } from "@/finance/read-states";
import { TimeZoneSettingsCard } from "@/finance/time-zone-settings";
import { CsvExportSettingsCard } from "@/finance/csv-export-settings";
import { appearances, useAppearance } from "@/theme/appearance";

const appearanceIcons = { System: "system", Light: "sun", Dark: "moon" } as const;

export default function Settings() {
  const gate = useConfiguredAccountGate();
  const { account, scope } = useFinance();
  const { preference, choose } = useAppearance();
  const scroll = useWorkspaceScroll("Settings");
  if (!gate) return null;
  return <Content {...scroll}>
    <Card title="Account">
      {scope.ready ? <>
        <Copy>Signed in with Google</Copy>
        <Copy tone="mutedForeground">Base currency · {account.currency}</Copy>
        <Action label="Refresh account" disabled={gate.state.busy} onPress={() => void gate.session.revalidate(true)} />
      </> : <FinancialSessionMessage />}
    </Card>
    <TimeZoneSettingsCard />
    <Card title="Appearance"><Segments options={appearances} value={preference} choose={choose} label="Appearance" icons={appearanceIcons} /></Card>
    <Card title="CSV import">
      <Copy tone="mutedForeground">Review and map transactions from a CSV before adding them to your account.</Copy>
      <Action label={scope.pendingImport ? "Review last import" : "Choose CSV"} kind="primary" disabled={!scope.ready}
        onPress={() => router.push({ pathname: "/csv-import", params: { pick: scope.pendingImport ? "no" : "yes" } })} />
    </Card>
    <CsvExportSettingsCard />
    <Card title="Sign out">
      <Copy tone="mutedForeground">End the CashContour session on this device.</Copy>
      <Action label="Sign out" kind="danger" onPress={() => {
        const unresolved = scope.pendingImport && !scope.importOutcome;
        Alert.alert("Sign out?", unresolved
          ? "Check the last import to see whether it was recorded. Signing out clears the recovery key on this device."
          : "You’ll need to sign in again on this device.", [
          { text: "Cancel", style: "cancel" },
          ...(unresolved ? [{ text: "Review last import", onPress: () => router.push("/csv-import") }] : []),
          { text: "Sign out", style: "destructive", onPress: () => void gate.session.signOut() },
        ]);
      }} />
    </Card>
  </Content>;
}
