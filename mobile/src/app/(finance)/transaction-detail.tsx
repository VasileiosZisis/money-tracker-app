import { useQuery } from "@tanstack/react-query";
import { uuid } from "expo";
import { router, useLocalSearchParams, usePreventRemove } from "expo-router";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import { AccountApiError, type FinanceMutation, type TransactionDetail } from "@/auth/account-api";
import { Action, Card, Copy, DetailFrame, Feedback, MoneyRow } from "@/components/native-ui";
import { useFinance } from "@/finance/finance-context";
import { formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { PendingMutationNotice } from "@/finance/pending-mutation-notice";
import { FinancialSessionMessage } from "@/finance/read-states";
import { useShowSuccessNotice } from "@/finance/success-notice-provider";

export default function TransactionDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { scope, account } = useFinance();
  const showSuccess = useShowSuccessNotice();
  const [notice, setNotice] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const submitting = useRef(false);
  const allowClose = usePreventRemove(deleting);
  const query = useQuery({
    queryKey: ["finance", "transaction-detail", id],
    queryFn: ({ signal }) => scope.transactionDetail(id ?? "", signal),
    enabled: scope.ready && Boolean(id),
  });
  const record = scope.ready && !query.isError ? query.data : undefined;
  const unavailable = !id || query.error instanceof AccountApiError && query.error.code === "RECORD_NOT_FOUND";
  function close() {
    if (submitting.current) return;
    if (router.canGoBack()) router.back();
    else router.replace("/transactions");
  }
  function confirmDelete(transaction: TransactionDetail) {
    const planned = transaction.planned.length
      ? " Its associated planned occurrences will return to unhandled. The recurring plans will remain." : "";
    Alert.alert("Delete transaction?", `This removes the transaction from actual totals.${planned}`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void remove(transaction); } },
    ]);
  }
  async function remove(transaction: TransactionDetail) {
    if (submitting.current) return;
    const command: FinanceMutation = { operation: "transaction.delete", id: transaction.id, revision: transaction.deletionRevision };
    submitting.current = true;
    setDeleting(true);
    setNotice("");
    setUnconfirmed(false);
    try {
      const result = await scope.saveMutation(command, () => uuid.v4());
      if (result.status === "saved") {
        submitting.current = false;
        allowClose();
        showSuccess("Transaction deleted.");
        close();
      } else if (result.status === "rejected" && (result.error.code === "STALE_RECORD" || result.error.code === "RECORD_NOT_FOUND")) {
        setNotice("The transaction changed. Review the current details before deleting.");
        void query.refetch();
      } else if (result.status === "uncertain" || result.status === "reconcile") {
        setUnconfirmed(true);
      } else {
        setNotice("The transaction couldn’t be deleted. Try again.");
      }
    } catch {
      // The session ended and this screen is leaving its account scope.
    } finally {
      submitting.current = false;
      setDeleting(false);
    }
  }
  const retry = record && scope.canRetryMutation({
    operation: "transaction.delete", id: record.id, revision: record.deletionRevision,
  });
  const pending = Boolean(scope.pendingExpense || scope.pendingMutation);

  return <DetailFrame title="Transaction" close={close} closeLabel="Back">
    {!scope.ready ? <FinancialSessionMessage /> : <>
      <PendingMutationNotice />
      {!!notice && <Copy accessibilityLiveRegion="polite">{notice}</Copy>}
      {pending && unconfirmed && <Copy accessibilityLiveRegion="polite">
        We couldn’t verify the deletion. Retry the same deletion or verify the interrupted change.
      </Copy>}
      {unavailable ? <Feedback text="This transaction is no longer available." />
        : query.isPending ? <Feedback text="Loading transaction…" busy />
        : query.isError ? <Feedback text="Couldn’t load transaction details." retry={() => void query.refetch()} /> : null}
      {record && !unavailable && <>
        <Card title={record.category.name}>
          <MoneyRow title={record.type === "EXPENSE" ? "Expense" : "Income"}
            amount={(record.type === "INCOME" ? "+" : "") + formatMoney(record.type === "EXPENSE" ? "-" + record.amount : record.amount, account.currency)}
            tone={record.type === "EXPENSE" ? "destructive" : "success"} />
          <MoneyRow title="Date" subtitle={formatLocalDate(record.localDate)} />
          {(record.subcategory || record.category.isArchived) && <MoneyRow title="Classification"
            subtitle={[record.subcategory?.name, record.category.isArchived && "Archived category"].filter(Boolean).join(" · ")} />}
          {record.source && <MoneyRow title="Source" subtitle={record.source} />}
          {record.note && <MoneyRow title="Note" subtitle={record.note} />}
        </Card>
        {record.planned.length > 0 && <Card title="Planned occurrences">
          {record.planned.map((item) => <MoneyRow key={item.id} title={item.name}
            subtitle={[
              item.type === "BILL" ? "Planned bill" : "Planned income",
              formatPeriod(item.month),
              item.paymentSource === "GENERATED" ? "Created from the plan" : item.paymentSource === "LINKED" ? "Linked transaction" : null,
            ].filter(Boolean).join(" · ")} />)}
        </Card>}
        <Action label="Edit transaction" disabled={scope.savingWrite || pending || query.isFetching}
          onPress={() => router.push({ pathname: "/edit-transaction", params: { id: record.id } })} />
        <Action label={retry ? "Retry deletion" : "Delete transaction"} kind="danger"
          disabled={scope.savingWrite || (pending && !retry) || query.isFetching}
          onPress={() => confirmDelete(record)} />
      </>}
    </>}
  </DetailFrame>;
}
