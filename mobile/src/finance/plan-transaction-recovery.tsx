import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { usePreventRemove } from "expo-router";
import { Action, Card, Copy, DetailFrame, Feedback, MoneyRow } from "@/components/native-ui";
import { useFinance } from "./finance-context";
import { formatLocalDate, formatMoney, formatPeriod } from "./format";
import { closePlanScreen } from "./plan-save";
import { FinancialSessionMessage } from "./read-states";

export default function PlanTransactionRecovery() {
  const { scope } = useFinance();
  const marker = scope.pendingExpense;
  const [message, setMessage] = useState("");
  usePreventRemove(true, ({ repeat }) => {
    if (!scope.isWriteBusy()) repeat();
  });
  const close = () => { if (!scope.isWriteBusy()) closePlanScreen(); };
  const history = useQuery({
    queryKey: ["finance", "transactions", "planning-recovery", marker?.key],
    queryFn: ({ signal }) => scope.transactions({ month: marker?.month }, signal),
    enabled: scope.ready && !!marker,
  });

  async function verify() {
    if (scope.isWriteBusy() || !marker || !history.isSuccess || history.isFetching) return;
    try {
      const result = await scope.reconcileExpense(marker);
      setMessage(!result ? "Couldn’t verify the previous transaction. Try again."
        : result.status === "recorded" ? "The previous transaction was recorded."
          : "The previous transaction was not recorded.");
    } catch { /* The financial session changed. */ }
  }

  return <DetailFrame title="Verify transaction" close={close} closeDisabled={scope.savingWrite}>
    {!scope.ready ? <FinancialSessionMessage /> : <>
      {!!message && <Copy accessibilityLiveRegion="polite">{message}</Copy>}
      {!!marker && <>
        <Card title={formatPeriod(marker.month)}>
          <Copy>Review recent transactions in the previous submission’s month before checking whether it saved.</Copy>
          {history.isPending && <Feedback text="Loading transactions…" busy />}
          {history.isError && <Feedback text="Couldn’t load transactions." retry={() => void history.refetch()} />}
          {history.data?.items.map((row) => <MoneyRow key={row.id} title={row.category.name}
            subtitle={[formatLocalDate(row.localDate), row.subcategory?.name, row.source].filter(Boolean).join(" · ")}
            amount={formatMoney(row.type === "EXPENSE" ? "-" + row.amount : row.amount, history.data.currency)} />)}
          {history.isSuccess && history.data.items.length === 0 && <Copy>No transactions in this month.</Copy>}
          {history.data?.nextCursor && <Copy>Showing recent transactions.</Copy>}
        </Card>
        <Action label="Check previous save" kind="primary" disabled={!history.isSuccess || history.isFetching || scope.savingWrite}
          onPress={() => void verify()} />
      </>}
      {!marker && <Action label="Return to Planned" onPress={close} />}
    </>}
  </DetailFrame>;
}
