import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Linking, RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import type { InsightsData } from "@/auth/account-api";
import { useConfiguredAccountGate } from "@/auth/account-gate";
import { chartMonth, InspectChart } from "@/components/financial-chart";
import { Action, Card, Content, Copy, Feedback, Metric, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { useFinance } from "@/finance/finance-context";
import {
  cashFlowPeriods, cashFlowPresentation, cashFlowQuery, cashFlowTransactionFilters, defaultCashFlowPeriod, insightsCoverage,
  inspectedCashFlowMonth, matchCashFlowResponse, sameInsightsPeriod, type CashFlowPeriod,
} from "@/finance/insights-cash-flow";
import { FinancialSessionMessage } from "@/finance/read-states";
import { SpendingHabits } from "@/finance/spending-habits";
import { tokens } from "@/theme/colors";

const sections = ["Cash flow", "Spending habits", "Changes"] as const;
type Section = typeof sections[number];
const series = ["Income", "Spending"] as const;
const changesAnchor = "insights-changes-over-time-group";

function Coverage({ data }: { data: InsightsData }) {
  const { requestedRange, coveredRange } = insightsCoverage(data.history);
  return <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
    <Copy variant="small" tone="mutedForeground">Requested · {requestedRange}</Copy>
    <Copy variant="small" tone="mutedForeground">{coveredRange
      ? `Available · ${coveredRange} · ${data.history.completedMonthCount} of ${data.selection.period} completed months`
      : "Available · No completed months"}</Copy>
  </View>;
}

function MonthlyResult({ data, remembered, remember }: { data: InsightsData; remembered?: string; remember: (month: string) => void }) {
  const { historyDrillRef } = useFinance();
  const { currency, history, monthlyResult } = data;
  const { months, hasLimitedHistory, positiveMonthCount, negativeMonthCount, breakEvenMonthCount } = monthlyResult;
  const { points, typical, gap } = useMemo(() => cashFlowPresentation(data), [data]);
  const chart = useMemo(() => points.map((point, index) => ({ ...point, tickLabel: chartMonth(months[index].month) })), [months, points]);
  const inspected = inspectedCashFlowMonth(months, remembered);
  const index = inspected ? months.indexOf(inspected) : -1;
  const count = history.completedMonthCount;
  return <Card title="Monthly result">
    <Coverage data={data} />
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
  const activeSection = useRef<Section>("Cash flow");
  const [period, setPeriod] = useState<CashFlowPeriod>(defaultCashFlowPeriod);
  const [remembered, remember] = useState<string>();
  const [categoryId, setCategoryId] = useState<string>();
  const [webError, setWebError] = useState(false);
  const spendingView = useRef<ComponentRef<typeof ScrollView>>(null);
  const trendControl = useRef<ComponentRef<typeof View>>(null);
  const workspaceFocused = useRef(false);
  const trendTop = useRef(0);
  const pendingTrendJump = useRef<string | null>(null);
  const selection = cashFlowQuery(period, account, categoryId);
  const [last, setLast] = useState<{ key: typeof selection.key; data: InsightsData }>();
  const result = useQuery({
    queryKey: selection.key,
    queryFn: async ({ signal }) =>
      matchCashFlowResponse(await scope.insights(selection.query, signal), selection.query, account, retryAccount),
    staleTime: 30_000, enabled: ready,
    // Account totals are the same across category selections. Keep the
    // surrounding cards in place while replacing only the selected trend.
    placeholderData: (previous, previousQuery) => sameInsightsPeriod(selection.key, previousQuery?.queryKey) ? previous : undefined,
  });
  useFocusEffect(useCallback(() => {
    workspaceFocused.current = ready;
    if (ready) void cache.refetchQueries({ queryKey: ["finance", "insights"], type: "active", stale: true, fetchStatus: "idle" });
    return () => { workspaceFocused.current = false; };
  }, [cache, ready]));
  const scrollToTrend = useCallback(() => {
    spendingView.current?.scrollTo({ y: Math.max(0, trendTop.current - scroll.nativeHeaderInset - tokens.space.gutter), animated: false });
  }, [scroll.nativeHeaderInset]);
  const focusTrend = useCallback(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (enabled && workspaceFocused.current && activeSection.current === "Spending habits" && trendControl.current) {
        AccessibilityInfo.sendAccessibilityEvent(trendControl.current, "focus");
      }
    });
  }, []);
  const settledCategory = result.isPlaceholderData ? null : result.data?.selection.selectedCategoryId;
  useEffect(() => {
    if (section !== "Spending habits" || !settledCategory || settledCategory !== pendingTrendJump.current) return;
    const frame = requestAnimationFrame(() => {
      if (pendingTrendJump.current !== settledCategory) return;
      pendingTrendJump.current = null;
      scrollToTrend();
      focusTrend();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusTrend, scrollToTrend, section, settledCategory]);
  if (ready && result.data) {
    const next = inspectedCashFlowMonth(result.data.monthlyResult.months, remembered)?.month;
    if (next !== remembered) remember(next);
    if (!result.isPlaceholderData) {
      if (result.data !== last?.data || !sameInsightsPeriod(selection.key, last.key)) setLast({ key: selection.key, data: result.data });
      if (categoryId && result.data.selection.selectedCategoryId === null) setCategoryId(undefined);
    }
  }
  const data = result.data ?? (sameInsightsPeriod(selection.key, last?.key) ? last?.data : undefined);

  const openWeb = async () => {
    if (!gate) return;
    setWebError(false);
    try {
      await Linking.openURL(`${gate.insightsUrl}?period=${period}#${changesAnchor}`);
    } catch {
      setWebError(true);
    }
  };
  const refresh = () => { void result.refetch(); };
  const chooseCategory = (id: string) => {
    pendingTrendJump.current = null;
    setCategoryId(id);
  };
  const followComposition = (id: string) => {
    pendingTrendJump.current = id === categoryId ? null : id;
    setCategoryId(id);
    scrollToTrend();
    focusTrend();
  };
  if (!ready) return <Content {...scroll}><FinancialSessionMessage /></Content>;
  const navigation = <Segments options={sections} value={section}
    choose={(next) => { activeSection.current = next; setWebError(false); setSection(next); }} label="Insights section" />;
  const periodControl = <Card>
    <Copy variant="label">Completed months</Copy>
    <Segments options={cashFlowPeriods} value={period} choose={setPeriod} label="Completed months" />
  </Card>;
  return <View style={{ flex: 1 }}>
    {sections.map((entry) => {
      const active = entry === section;
      const native = entry !== "Changes";
      return <View key={entry} style={[StyleSheet.absoluteFill, !active && { opacity: 0 }]}
        pointerEvents={active ? "auto" : "none"} accessibilityElementsHidden={!active}
        importantForAccessibility={active ? "auto" : "no-hide-descendants"}>
        <Content {...scroll} onScroll={active ? scroll.onScroll : undefined}
          ref={entry === "Spending habits" ? spendingView : undefined}
          refreshControl={native ? <RefreshControl enabled={active} refreshing={active && result.isRefetching && !result.isPlaceholderData}
            onRefresh={active ? refresh : undefined} tintColor={palette.primary} colors={[palette.primary]} /> : undefined}>
          {navigation}
          {native && periodControl}
          {native && !data && result.isPending && <Card><Feedback text="Loading Insights…" busy /></Card>}
          {native && result.isError && (entry === "Cash flow" || !data || !!result.data) && <Card><Feedback text={data
            ? "Couldn’t refresh Insights." : "Couldn’t load Insights."} retry={refresh} /></Card>}
          {entry === "Cash flow" && data && <MonthlyResult data={data} remembered={remembered} remember={remember} />}
          {entry === "Spending habits" && <>
            {data && <Coverage data={data} />}
            <SpendingHabits data={data} categoryId={categoryId} choose={chooseCategory} followComposition={followComposition}
              trendControl={(view) => { trendControl.current = view; }}
              onTrendLayout={({ nativeEvent }) => { trendTop.current = nativeEvent.layout.y; }}
              trendPending={result.isPlaceholderData || result.isPending} trendFailed={result.isError} retry={refresh} />
          </>}
          {!native && <Card title="Changes over time">
            <Copy tone="mutedForeground">Explore these analyses in the CashContour web app.</Copy>
            <Action label="Open in web app" kind="navigation" onPress={() => void openWeb()} />
            {webError && <Feedback text="Couldn’t open the web app. Try again." />}
          </Card>}
        </Content>
      </View>;
    })}
  </View>;
}

export default function InsightsScreen() {
  const { scope: { cache } } = useFinance();
  const [owner, setOwner] = useState({ cache, generation: 0 });
  if (owner.cache !== cache) setOwner({ cache, generation: owner.generation + 1 });
  return <InsightsWorkspace key={owner.generation} />;
}
