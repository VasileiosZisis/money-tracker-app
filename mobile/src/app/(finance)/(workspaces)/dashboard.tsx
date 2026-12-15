import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, useWindowDimensions } from "react-native";
import type { BalanceRange } from "@/auth/dashboard-contract";
import { Action, Card, Content, Copy, Feedback, MonthStepper, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { MonthlySpendings, NeedsAttention, PlannedItems, PlanningForecast, RecentTransactions } from "@/finance/dashboard-details";
import { BalanceRangeControl, MonthlySnapshot, TotalBalanceContents } from "@/finance/dashboard-overview";
import { useFinance } from "@/finance/finance-context";
import { adjacentMonth, formatPeriod } from "@/finance/format";
import { PendingMutationNotice } from "@/finance/pending-mutation-notice";
import { FinancialSessionMessage } from "@/finance/read-states";

const initialRange: BalanceRange = { balanceRange: "all-time" };

export default function DashboardScreen() {
  const { scope, account, palette, historyDrillRef } = useFinance();
  const { ready, cache } = scope;
  const scroll = useWorkspaceScroll("Dashboard");
  const picker = usePicker();
  const { width, fontScale } = useWindowDimensions();
  const stackBalanceHeader = width < 360 || fontScale > 1.25;
  const [selectedMonth, setSelectedMonth] = useState<string>();
  const [range, setRange] = useState<BalanceRange>(initialRange);
  const month = selectedMonth ?? account.currentMonth;
  const monthly = useQuery({
    queryKey: ["finance", "dashboard", "month", month, account.localDate, account.currency, account.timeZone],
    queryFn: ({ signal }) => scope.dashboardMonth(month, signal),
    staleTime: 30_000, enabled: ready,
  });
  const balance = useQuery({
    queryKey: ["finance", "dashboard", "balance", range, account.currentMonth, account.currency, account.timeZone],
    queryFn: ({ signal }) => scope.dashboardBalance(range, signal),
    staleTime: 30_000, enabled: ready,
  });
  useFocusEffect(useCallback(() => {
    if (!ready) return;
    void cache.refetchQueries({ queryKey: ["finance", "dashboard"], type: "active", stale: true });
  }, [cache, ready]));

  const drill = useCallback((categoryId?: string, subcategoryId?: string | null) => {
    historyDrillRef.current = {
      month, type: categoryId ? "EXPENSE" : undefined, categoryId,
      subcategoryId: subcategoryId ?? undefined, withoutSubcategory: subcategoryId === null ? "true" : undefined,
    };
    router.navigate("/transactions");
  }, [historyDrillRef, month]);

  function chooseMonth() {
    const options = new Set([month, account.currentMonth]);
    for (let distance = -12; distance <= 12; distance++) options.add(adjacentMonth(month, distance));
    picker.open({ title: "Dashboard month", ordered: true, selected: month,
      options: [...options].sort().reverse().map((id) => ({ id, label: formatPeriod(id) })),
      choose: (value) => setSelectedMonth(value === account.currentMonth ? undefined : value) });
  }

  function refresh() {
    if (!ready) return;
    void monthly.refetch();
    void balance.refetch();
  }
  if (!ready) return <Content {...scroll}><FinancialSessionMessage /></Content>;

  const previous = adjacentMonth(month, -1);
  const next = adjacentMonth(month, 1);
  const data = monthly.data;
  return <Content {...scroll}
    refreshControl={<RefreshControl refreshing={monthly.isRefetching || balance.isRefetching}
      onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}>
    <PendingMutationNotice />
    <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Overview</Copy>
    <Card title="Total Balance" compact stackHeader={stackBalanceHeader}
      trailing={<BalanceRangeControl range={balance.data?.selection ?? range}
        setRange={setRange} currentMonth={account.currentMonth} stacked={stackBalanceHeader} />}>
      {balance.isPending && <Feedback text="Loading completed-month balance…" busy />}
      {balance.isError && <Feedback text={balance.data ? "Couldn’t refresh Total Balance." : "Couldn’t load Total Balance."}
        retry={() => void balance.refetch()} />}
      {balance.data?.validationError && <Copy variant="small" tone="destructive" accessibilityLiveRegion="polite">
        {balance.data.validationError} Showing All time.
      </Copy>}
      {balance.data && <TotalBalanceContents data={balance.data} />}
      <Action label="Balance adjustments" kind="navigation" onPress={() => router.push("/balance-adjustments")} />
    </Card>
    <MonthStepper label={formatPeriod(month)} open={chooseMonth}
      previous={previous !== month ? () => setSelectedMonth(previous) : undefined}
      next={next !== month ? () => setSelectedMonth(next) : undefined} />
    {monthly.isPending && <Card title="Monthly Snapshot"><Feedback text="Loading selected month…" busy /></Card>}
    {monthly.isError && <Card><Feedback text={data ? "Couldn’t refresh this month." : "Couldn’t load the selected month."}
      retry={() => void monthly.refetch()} /></Card>}
    {data && <>
      <MonthlySnapshot data={data} />
      <MonthlySpendings key={month} data={data} drill={drill} />
      <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Outlook</Copy>
      <PlanningForecast data={data} />
      <NeedsAttention items={data.attention} month={data.month} />
      <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Activity</Copy>
      <PlannedItems data={data} />
      <RecentTransactions items={data.recent} currency={data.currency} drill={drill} />
    </>}
    {picker.sheet}
  </Content>;
}
