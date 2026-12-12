import { useLocalSearchParams } from "expo-router";
import { TransactionEntry } from "@/finance/transaction-entry";

export default function AddTransactionScreen() {
  const { origin } = useLocalSearchParams<{ origin?: string }>();
  return <TransactionEntry origin={origin} />;
}
