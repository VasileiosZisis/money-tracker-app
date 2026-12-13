import { router } from "expo-router";
import { Action, Card, Copy, DetailFrame, Feedback, MoneyRow } from "@/components/native-ui";
import { useBalanceAdjustments } from "@/finance/adjustments-query";
import { useFinance } from "@/finance/finance-context";
import { formatMoney, formatPeriod } from "@/finance/format";
import { PendingMutationNotice } from "@/finance/pending-mutation-notice";
import { FinancialSessionMessage } from "@/finance/read-states";

export default function BalanceAdjustmentsScreen() {
  const { scope, account } = useFinance();
  const query = useBalanceAdjustments();
  return <DetailFrame title="Balance adjustments" close={() => {
    if (router.canGoBack()) router.back();
    else router.replace("/dashboard");
  }}>
    {!scope.ready ? <FinancialSessionMessage /> : <>
      <Copy>Adjustments add money to Total Balance for a completed month. Actual transactions and forecasts are unaffected.</Copy>
      <PendingMutationNotice />
      <Action label="Add adjustment" kind="primary" icon="add" onPress={() => router.push("/balance-adjustment-editor")} />
      {query.isPending && <Feedback text="Loading adjustments…" busy />}
      {query.isError && <Feedback text={query.data ? "Couldn’t refresh adjustments." : "Couldn’t load adjustments."}
        retry={() => void query.refetch()} />}
      {query.data && (query.data.items.length === 0 ? <Card><Copy tone="mutedForeground">No balance adjustments yet.</Copy></Card> :
        <Card title="Recorded adjustments">
          {query.data.items.map((row) => <MoneyRow key={row.id} title={formatPeriod(row.effectiveMonth)} subtitle={row.note ?? undefined}
            amount={formatMoney(row.amount, account.currency)}
            onPress={() => router.push({ pathname: "/balance-adjustment-editor", params: { id: row.id } })} />)}
        </Card>)}
    </>}
  </DetailFrame>;
}
