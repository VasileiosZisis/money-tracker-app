import { Alert } from "react-native";

import { useConfiguredAccountGate } from "@/auth/account-gate";
import { Action, Card, Content, Copy, Feedback, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { useFinance } from "@/finance/finance-context";
import { FinancialSessionMessage } from "@/finance/read-states";
import { appearances, useAppearance } from "@/theme/appearance";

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
    <Card title="Account time zone">{scope.ready && <Copy>{account.timeZone}</Copy>}<Feedback text="Change your account time zone in the web app." /></Card>
    <Card title="Appearance"><Segments options={appearances} value={preference} choose={choose} label="Appearance" /></Card>
    <Card title="CSV import"><Feedback text="CSV import is available in the web app." /></Card>
    <Card title="CSV export"><Feedback text="CSV export is available in the web app." /></Card>
    <Card title="Sign out">
      <Copy tone="mutedForeground">End the CashContour session on this device.</Copy>
      <Action label="Sign out" kind="danger" onPress={() => Alert.alert("Sign out?", "You’ll need to sign in again on this device.", [
        { text: "Cancel", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: () => void gate.session.signOut() },
      ])} />
    </Card>
  </Content>;
}
