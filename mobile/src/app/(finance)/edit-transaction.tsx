import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { AccountApiError } from "@/auth/account-api";
import { DetailFrame, Feedback } from "@/components/native-ui";
import { useFinance } from "@/finance/finance-context";
import { FinancialSessionMessage } from "@/finance/read-states";
import { TransactionEntry } from "@/finance/transaction-entry";

export default function EditTransactionScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { scope } = useFinance();
  const query = useQuery({
    queryKey: ["finance", "transaction-detail", id],
    queryFn: ({ signal }) => scope.transactionDetail(id ?? "", signal),
    enabled: scope.ready && Boolean(id),
  });
  // Keep the draft mounted during same-account renewal. TransactionEntry hides it until verification.
  if (query.data) return <TransactionEntry key={query.data.id} record={query.data} />;
  const deleted = !id || query.error instanceof AccountApiError && query.error.code === "RECORD_NOT_FOUND";
  return <DetailFrame title="Edit Transaction" close={() => {
    if (router.canGoBack()) router.back(); else router.replace("/transactions");
  }} closeLabel="Close">
    {!scope.ready ? <FinancialSessionMessage />
      : deleted ? <Feedback text="This transaction is no longer available." />
      : query.isPending ? <Feedback text="Loading transaction…" busy />
      : <Feedback text="Couldn’t load the transaction." retry={() => void query.refetch()} />}
  </DetailFrame>;
}
