import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Linking, RefreshControl, View } from "react-native";

import type { InsightsData } from "@/auth/account-api";
import { useConfiguredAccountGate } from "@/auth/account-gate";
import { chartMonth, InspectChart } from "@/components/financial-chart";
import { Action, Card, Content, Copy, Feedback, Metric, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { useFinance } from "@/finance/finance-context";
import {
  cashFlowPeriods, cashFlowPresentation, cashFlowQuery, cashFlowTransactionFilters, defaultCashFlowPeriod,
  inspectedCashFlowMonth, matchCashFlowResponse, type CashFlowPeriod,
} from "@/finance/insights-cash-flow";
import { FinancialSessionMessage } from "@/finance/read-states";
import { tokens } from "@/theme/colors";

const sections = ["Cash flow", "Spending habits", "Changes"] as const;
type Section = typeof sections[number];
const series = ["Income", "Spending"] as const;
const webSections = {
  "Spending habits": { title: "Spending habits", anchor: "insights-spending-habits-group" },
  Changes: { title: "Changes over time", anchor: "insights-changes-over-time-group" },
};

function MonthlyResult({ data, remembered, remember }: { data: InsightsData; remembered?: string; remember: (month: string) => void }) {
  const { historyDrillRef } = useFinance();
  const { currency, history, monthlyResult } = data;
  const { months, hasLimitedHistory, positiveMonthCount, negativeMonthCount, breakEvenMonthCount } = monthlyResult;
  const { requestedRange, coveredRange, points, typical, gap } = useMemo(() => cashFlowPresentation(data), [data]);
  const chart = useMemo(() => points.map((point, index) => ({ ...point, tickLabel: chartMonth(months[index].month) })), [months, points]);
  const inspected = inspectedCashFlowMonth(months, remembered);
  const index = inspected ? months.indexOf(inspected) : -1;
  const count = history.completedMonthCount;
  return <Card title="Monthly result">
    <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
      <Copy variant="small" tone="mutedForeground">Requested · {requestedRange}</Copy>
      <Copy variant="small" tone="mutedForeground">{coveredRange
        ? `Available · ${coveredRange} · ${count} of ${data.selection.period} completed months`
        : "Available · No completed months"}</Copy>
    </View>
    <Metric label="Typical monthly result" value={typical?.label ?? "Unavailable"} tone={typical?.tone}
      hero={!!typical} monetary={!!typical} />
    <Copy variant="small" tone="mutedForeground">{typical
      ? `Median of ${count} completed ${count === 1 ? "month" : "months"}`
      : "Complete a tracked month to establish a baseline."}</Copy>
    {hasLimitedHistory && count > 0 && <Copy variant="small" tone="warning">Limited history · Fewer than 3 completed months</Copy>}
    {gap !== null && <Metric label="Break-even gap" value={gap} />}
    {count > 0 && <View style={{ gap: 8, flexDirection: "row", flexWrap: "wrap" }}>
      <Copy variant="small" tone="success">{positiveMonthCount} positive</Copy>
      <Copy variant="small" tone="destructive">{negativeMonthCount} negative</Copy>
      <Copy variant="small" tone="mutedForeground">{breakEvenMonthCount} break-even</Copy>
    </View>}
    {inspected ? <InspectChart key={months.map(({ month }) => month).join("/")}
      points={chart} names={series} currency={currency} semanticMoney distinguishSeries
      selectedIndex={index} onInspect={(next) => remember(months[next].month)} drillLabel="View transactions for this month"
      onDrill={() => {
        historyDrillRef.current = cashFlowTransactionFilters(inspected);
        router.navigate("/transactions");
      }} />
      : <Feedback text="No monthly activity yet. Record an income or expense to start tracking cash flow." />}
  </Card>;
}

function InsightsWorkspace() {
  const { scope, account, palette, retryAccount } = useFinance();
  const gate = useConfiguredAccountGate();
  const scroll = useWorkspaceScroll("Insights");
  const { cache, ready } = scope;
  const [section, setSection] = useState<Section>("Cash flow");
  const [period, setPeriod] = useState<CashFlowPeriod>(defaultCashFlowPeriod);
  const [remembered, remember] = useState<string>();
  const [webError, setWebError] = useState(false);
  const selection = cashFlowQuery(period, account);
  const result = useQuery({
    queryKey: selection.key,
    queryFn: async ({ signal }) =>
      matchCashFlowResponse(await scope.insights(selection.query, signal), selection.query, account, retryAccount),
    staleTime: 30_000, enabled: ready,
  });
  useFocusEffect(useCallback(() => {
    if (!ready) return;
    void cache.refetchQueries({ queryKey: ["finance", "insights"], type: "active", stale: true, fetchStatus: "idle" });
  }, [cache, ready]));
  if (ready && result.data) {
    const next = inspectedCashFlowMonth(result.data.monthlyResult.months, remembered)?.month;
    if (next !== remembered) remember(next);
  }

  const webSection = section === "Cash flow" ? null : webSections[section];
  const openWeb = async () => {
    if (!gate || !webSection) return;
    setWebError(false);
    try {
      await Linking.openURL(`${gate.insightsUrl}?period=${period}#${webSection.anchor}`);
    } catch {
      setWebError(true);
    }
  };
  const refresh = () => { void result.refetch(); };
  if (!ready) return <Content {...scroll}><FinancialSessionMessage /></Content>;
  return <Content {...scroll} refreshControl={!webSection ? <RefreshControl refreshing={result.isRefetching}
    onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} /> : undefined}>
    <Segments options={sections} value={section} choose={(next) => { setWebError(false); setSection(next); }} label="Insights section" />
    {webSection && <Card title={webSection.title}>
      <Copy tone="mutedForeground">Explore these analyses in the CashContour web app.</Copy>
      <Action label="Open in web app" kind="navigation" onPress={() => void openWeb()} />
      {webError && <Feedback text="Couldn’t open the web app. Try again." />}
    </Card>}
    <View style={webSection ? { display: "none" } : { gap: tokens.space.related }}>
      <Card>
        <Copy variant="label">Completed months</Copy>
        <Segments options={cashFlowPeriods} value={period} choose={setPeriod} label="Completed months" />
      </Card>
      {result.isPending && <Card title="Monthly result"><Feedback text="Loading cash flow…" busy /></Card>}
      {result.isError && <Card><Feedback text={result.data
        ? "Couldn’t refresh cash flow." : "Couldn’t load cash flow."} retry={refresh} /></Card>}
      {result.data && <MonthlyResult data={result.data} remembered={remembered} remember={remember} />}
    </View>
  </Content>;
}

export default function InsightsScreen() {
  const { scope: { cache } } = useFinance();
  const [owner, setOwner] = useState({ cache, generation: 0 });
  if (owner.cache !== cache) setOwner({ cache, generation: owner.generation + 1 });
  return <InsightsWorkspace key={owner.generation} />;
}
