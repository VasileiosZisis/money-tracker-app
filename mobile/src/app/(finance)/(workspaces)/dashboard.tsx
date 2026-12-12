import { useQuery } from "@tanstack/react-query";
import { RefreshControl, View } from "react-native";

import { Card, Content, Copy, Metric } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { useFinance } from "@/finance/finance-context";
import { PendingMutationNotice } from "@/finance/pending-mutation-notice";
import { formatMoney, formatPeriod } from "@/finance/format";
import { FinancialSessionMessage, ReadMessage } from "@/finance/read-states";

export default function DashboardScreen() {
  const { scope, account, palette } = useFinance();
  const scroll = useWorkspaceScroll("Dashboard");
  const query = useQuery({
    queryKey: ["finance", "dashboard", account.localDate, account.currency, account.timeZone],
    queryFn: ({ signal }) => scope.dashboard(signal),
    staleTime: 30_000,
    enabled: scope.ready,
  });
  const summary = query.data;
  const refresh = () => { if (scope.ready) void query.refetch(); };

  return <Content {...scroll}
    refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}>
    <PendingMutationNotice />
    <Card title="Monthly Snapshot">
      {scope.ready && <Copy variant="small" tone="mutedForeground">{formatPeriod(summary?.month ?? account.currentMonth)}</Copy>}
      {!scope.ready && <FinancialSessionMessage />}
      {scope.ready && summary && <>
        <Metric hero label="Net left now" value={formatMoney(summary.netLeft, summary.currency)} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
          <Metric label="Actual income" value={formatMoney(summary.actualIncome, summary.currency)} tone="success" />
          <Metric label="Actual expenses" value={formatMoney(summary.actualExpense, summary.currency)} />
        </View>
        {summary.actualIncome === "0.00" && summary.actualExpense === "0.00" && <ReadMessage message="No transactions this month." />}
      </>}
      {scope.ready && query.isPending && <ReadMessage message="Loading monthly totals…" busy />}
      {scope.ready && query.isError && <ReadMessage message={summary ? "Couldn’t refresh monthly totals." : "Couldn’t load monthly totals."} onRetry={refresh} />}
    </Card>
  </Content>;
}
