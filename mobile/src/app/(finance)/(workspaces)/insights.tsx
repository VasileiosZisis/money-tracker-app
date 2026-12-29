import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import type { InsightsData } from "@/auth/account-api";
import { InspectChart } from "@/components/financial-chart";
import { Card, Content, Copy, Feedback, Metric, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { AnnualCard, DriversCard, UnusualMonthsCard } from "@/finance/changes";
import { useFinance } from "@/finance/finance-context";
import {
  cashFlowPeriods, cashFlowPresentation, cashFlowQuery, cashFlowTransactionFilters, defaultCashFlowPeriod, insightsCoverage,
  inspectedCashFlowMonth, matchCashFlowResponse, sameInsightsClock, sameInsightsComparison, sameInsightsPeriod, type CashFlowPeriod,
} from "@/finance/insights-cash-flow";
import { settledDriverPair, type DriversWindow } from "@/finance/insights-changes";
import { FinancialSessionMessage } from "@/finance/read-states";
import { SpendingHabits } from "@/finance/spending-habits";
import { tokens } from "@/theme/colors";

const sections = ["Cash flow", "Spending habits", "Changes"] as const;
type Section = typeof sections[number];
const series = ["Income", "Spending"] as const;
type Controls = { period: CashFlowPeriod; categoryId?: string; window?: DriversWindow; pair?: string };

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
  const chart = useMemo(() => points.map((point, index) => ({ ...point, month: months[index].month })), [months, points]);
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
  const scroll = useWorkspaceScroll("Insights");
  const { cache, ready } = scope;
  const [section, setSection] = useState<Section>("Cash flow");
  const activeSection = useRef<Section>("Cash flow");
  const [controls, setControls] = useState<Controls>({ period: defaultCashFlowPeriod });
  const [remembered, remember] = useState<string>();
  const sectionViews = useRef<Partial<Record<Section, ComponentRef<typeof ScrollView> | null>>>({});
  const sectionOffsets = useRef({ "Cash flow": 0, "Spending habits": 0, Changes: 0 });
  const restoreOffsets = useRef<typeof sectionOffsets.current | null>(null);
  const trendControl = useRef<ComponentRef<typeof View>>(null);
  const workspaceFocused = useRef(false);
  const trendTop = useRef(0);
  const pendingTrendJump = useRef<string | null>(null);
  const selection = cashFlowQuery(controls.period, account, controls.categoryId, controls.window, controls.pair);
  const [last, setLast] = useState<{ key: typeof selection.key; data: InsightsData }>();
  const result = useQuery({
    queryKey: selection.key,
    queryFn: async ({ signal }) =>
      matchCashFlowResponse(await scope.insights(selection.query, signal), selection.query, account, retryAccount),
    staleTime: 30_000, enabled: ready,
  });
  useFocusEffect(useCallback(() => {
    workspaceFocused.current = ready;
    if (ready) void cache.refetchQueries({ queryKey: ["finance", "insights"], type: "active", stale: true, fetchStatus: "idle" });
    return () => { workspaceFocused.current = false; };
  }, [cache, ready]));
  const scrollToTrend = useCallback(() => {
    sectionViews.current["Spending habits"]?.scrollTo({
      y: Math.max(0, trendTop.current - scroll.nativeHeaderInset - tokens.space.gutter), animated: false,
    });
  }, [scroll.nativeHeaderInset]);
  const focusTrend = useCallback(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (enabled && workspaceFocused.current && activeSection.current === "Spending habits" && trendControl.current) {
        AccessibilityInfo.sendAccessibilityEvent(trendControl.current, "focus");
      }
    });
  }, []);
  const settledCategory = result.data?.selection.selectedCategoryId;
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
    if (result.data !== last?.data || selection.key.some((part, index) => part !== last.key[index])) {
      setLast({ key: selection.key, data: result.data });
    }
  }
  // Keep each independent analysis rendered only while its own inputs and the
  // account clock match. Unchanged cards stay in place during selector reads.
  const snapshot = result.data ?? (sameInsightsClock(selection.key, last?.key) ? last?.data : undefined);
  const history = result.data ?? (sameInsightsPeriod(selection.key, last?.key) ? last?.data : undefined);
  const drivers = result.data?.drivers ?? (sameInsightsComparison(selection.key, last?.key) ? last?.data.drivers : undefined);
  const window = drivers ? drivers.window : controls.window;
  const pair = drivers ? drivers.selectedTargetMonth ?? undefined
    : controls.pair ?? snapshot?.drivers.availableTargetMonths[0];
  const categoryId = result.data ? settledCategory ?? undefined : controls.categoryId;
  const trendPending = !result.data && (!history || history.selection.selectedCategoryId !== (categoryId ?? null));
  useEffect(() => {
    if (!history || !restoreOffsets.current) return;
    const frame = requestAnimationFrame(() => {
      const offsets = restoreOffsets.current;
      restoreOffsets.current = null;
      if (!offsets) return;
      for (const entry of ["Cash flow", "Spending habits"] as const) {
        sectionViews.current[entry]?.scrollTo({ y: offsets[entry], animated: false });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [history, controls.period]);

  function commit(changes: Partial<Controls>) {
    // Keep comparison inputs stable across unrelated selections. Server
    // normalization updates the visible control without issuing a second read.
    setControls({ ...controls, categoryId, ...changes });
  }
  function choosePeriod(period: CashFlowPeriod) {
    // The pending history cards can temporarily shorten these scroll views.
    restoreOffsets.current ??= { ...sectionOffsets.current };
    commit({ period });
  }
  const refresh = () => { void result.refetch(); };
  const chooseCategory = (id: string) => {
    pendingTrendJump.current = null;
    if (id !== categoryId) commit({ categoryId: id });
  };
  const followComposition = (id: string) => {
    pendingTrendJump.current = id === categoryId ? null : id;
    if (id !== categoryId) commit({ categoryId: id });
    scrollToTrend();
    focusTrend();
  };
  if (!ready) return <Content {...scroll}><FinancialSessionMessage /></Content>;
  const navigation = <Segments options={sections} value={section}
    choose={(next) => { activeSection.current = next; setSection(next); }} label="Insights section" />;
  const periodControl = <>
    <Copy variant="label">Completed months</Copy>
    <Segments options={cashFlowPeriods} value={controls.period} choose={choosePeriod}
      label="Completed months" optionLabel={(value) => `${value} completed months`} />
  </>;
  return <View style={{ flex: 1 }}>
    {sections.map((entry) => {
      const active = entry === section;
      return <View key={entry} style={[StyleSheet.absoluteFill, !active && { opacity: 0 }]}
        pointerEvents={active ? "auto" : "none"} accessibilityElementsHidden={!active}
        importantForAccessibility={active ? "auto" : "no-hide-descendants"}>
        <Content {...scroll} ref={(view) => { sectionViews.current[entry] = view; }}
          onScroll={active ? (event) => {
            sectionOffsets.current[entry] = event.nativeEvent.contentOffset.y;
            scroll.onScroll(event);
          } : undefined}
          refreshControl={<RefreshControl enabled={active} refreshing={active && result.isRefetching}
            onRefresh={active ? refresh : undefined} tintColor={palette.primary} colors={[palette.primary]} />}>
          {navigation}
          {entry !== "Changes" && <Card>{periodControl}</Card>}
          {entry !== "Changes" && !history && result.isPending && <Card><Feedback text="Loading Insights…" busy /></Card>}
          {result.isError && (entry === "Cash flow" || entry === "Spending habits" && !history || !!result.data) && <Card><Feedback text={history
            ? "Couldn’t refresh Insights." : "Couldn’t load Insights."} retry={refresh} /></Card>}
          {entry === "Cash flow" && history && <MonthlyResult data={history} remembered={remembered} remember={remember} />}
          {entry === "Spending habits" && <>
            {history && <Coverage data={history} />}
            <SpendingHabits data={history} categoryId={categoryId} choose={chooseCategory} followComposition={followComposition}
              trendControl={(view) => { trendControl.current = view; }}
              onTrendLayout={({ nativeEvent }) => { trendTop.current = nativeEvent.layout.y; }}
              trendPending={trendPending && !result.isError} trendFailed={trendPending && result.isError} retry={refresh} />
          </>}
          {entry === "Changes" && <>
            <DriversCard reference={snapshot?.drivers} insight={drivers} window={window} pair={pair}
              chooseWindow={(next) => commit({ window: next, pair: settledDriverPair(drivers, controls.pair) })}
              choosePair={(next) => { if (next !== pair) commit({ window: 1, pair: next }); }}
              currency={account.currency} failed={result.isError} retry={refresh} />
            <UnusualMonthsCard data={history} periodControl={periodControl} failed={result.isError} retry={refresh} />
            <AnnualCard insight={snapshot?.yearOverYear} currency={account.currency} failed={result.isError} retry={refresh} />
          </>}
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
