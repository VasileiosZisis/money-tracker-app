import { router } from "expo-router";
import { useMemo, useState, type ComponentRef } from "react";
import { View, type LayoutChangeEvent } from "react-native";

import type { InsightsData } from "@/auth/account-api";
import { InspectChart } from "@/components/financial-chart";
import { Action, Card, Columns, Copy, Feedback, Metric, MoneyRow, percentWidth, usePicker } from "@/components/native-ui";
import { RangeGraphic } from "@/components/range-graphic";
import { useFinance } from "./finance-context";
import { formatPeriod } from "./format";
import { inspectedCashFlowMonth } from "./insights-cash-flow";
import { categoryComparison, categoryTrendFilters, categoryTrendPoint, consistencyGeometry, formatInsightMoney, formatInsightNet, variationLabels } from "./insights-spending";

const series = ["Category spending"] as const;
type Trend = NonNullable<InsightsData["categoryTrend"]>;
type ConsistencyMetric = NonNullable<InsightsData["consistency"]["income"]>;

function ConsistencyPanel({ subject, metric, currency }: {
  subject: "Income" | "Spending"; metric: ConsistencyMetric; currency: string;
}) {
  const money = (amount: string) => formatInsightMoney(amount, currency);
  return <Card inset title={subject}>
    <Copy variant="small" tone="mutedForeground">{metric.variationLevel === "NO_ACTIVITY"
      ? `No recorded ${subject.toLowerCase()}` : variationLabels[metric.variationLevel]}</Copy>
    <Metric label="Monthly median" value={money(metric.typical)} />
    <Copy variant="small" tone="mutedForeground">{subject} scale · observed minimum to maximum</Copy>
    <RangeGraphic {...consistencyGeometry(metric)} />
    <Columns>
      <View style={{ flex: 1 }}><Metric label="Minimum" value={money(metric.minimum)} /></View>
      <View style={{ flex: 1 }}><Metric label="Maximum" value={money(metric.maximum)} /></View>
    </Columns>
    <Copy variant="label">Middle 50%</Copy>
    <Columns>
      <View style={{ flex: 1 }}><Metric label="Lower quartile" value={money(metric.lowerQuartile)} /></View>
      <View style={{ flex: 1 }}><Metric label="Upper quartile" value={money(metric.upperQuartile)} /></View>
    </Columns>
  </Card>;
}

function Consistency({ insight, currency }: { insight: InsightsData["consistency"]; currency: string }) {
  const { income, expenses, negativeResults: context } = insight;
  return <Card title="Income and spending consistency">
    {insight.hasSufficientHistory && income && expenses && context ? <>
      <Copy variant="small" tone="mutedForeground">Each chart has its own scale. Compare the amounts shown below.</Copy>
      <ConsistencyPanel subject="Income" metric={income} currency={currency} />
      <ConsistencyPanel subject="Spending" metric={expenses} currency={currency} />
      <Card inset title="Negative-result context">
        <Copy variant="small" tone="mutedForeground">{context.totalMonthCount === 0
          ? "No negative-result months in this period."
          : `Patterns recorded alongside ${context.totalMonthCount} negative-result ${context.totalMonthCount === 1 ? "month" : "months"}.`}</Copy>
        <MoneyRow title="Below-typical income only" amount={String(context.belowTypicalIncomeOnlyCount)} monetary={false} />
        <MoneyRow title="Above-typical spending only" amount={String(context.aboveTypicalSpendingOnlyCount)} monetary={false} />
        <MoneyRow title="Both patterns" amount={String(context.bothCount)} monetary={false} />
        <MoneyRow title="Neither pattern" amount={String(context.neitherCount)} monetary={false} />
      </Card>
    </> : <Feedback text="At least three completed tracked months are needed to compare income and spending consistency." />}
  </Card>;
}

function Composition({ data, choose }: { data: InsightsData; choose: (id: string) => void }) {
  const { palette } = useFinance();
  const { totalExpenses, categories } = data.composition;
  return <Card title="Spending composition">
    <Metric label="Total completed-period expenses" value={formatInsightMoney(totalExpenses, data.currency)} />
    {categories.length === 0 ? <Feedback text="No recorded spending in the completed months shown." />
      : categories.map(({ categoryId, categoryName, total, sharePercent, isArchived }) => <View key={categoryId} style={{ gap: 4 }}>
        <MoneyRow title={categoryName} subtitle={`${sharePercent}% of completed spending`}
          status={isArchived ? "Archived" : undefined} amount={formatInsightMoney(total, data.currency)}
          accessibilityHint="Open Category Spending Trends" onPress={() => choose(categoryId)} />
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ width: percentWidth(Number(sharePercent)), minWidth: 2, height: 5, borderRadius: 3, backgroundColor: palette.charts[0] }} />
      </View>)}
  </Card>;
}

function TrendDetails({ trend, currency, remembered, remember, drill, expanded, setExpanded }: {
  trend: Trend; currency: string; remembered?: string; remember: (month: string) => void; drill: (month: string) => void;
  expanded: boolean; setExpanded: (expanded: boolean) => void;
}) {
  const { months, typicalSpending, currentMonthSpending, differenceFromTypical, completedMonthCount } = trend;
  const comparison = categoryComparison(differenceFromTypical, currency);
  const points = useMemo(() => months.map((month) => ({ ...categoryTrendPoint(month, currency), month: month.month })), [months, currency]);
  const selected = inspectedCashFlowMonth(months, remembered);
  return <>
    <Metric label="Typical completed-month spending" value={typicalSpending === null ? "Unavailable" : formatInsightMoney(typicalSpending, currency)}
      monetary={typicalSpending !== null} />
    <Copy variant="small" tone="mutedForeground">{completedMonthCount} completed category {completedMonthCount === 1 ? "month" : "months"}</Copy>
    {trend.hasLimitedHistory && <Copy variant="small" tone="warning">Limited category history</Copy>}
    <Metric label="Current month · incomplete actuals" value={formatInsightMoney(currentMonthSpending, currency)} />
    <Metric label="Compared with typical" value={comparison.value ?? "Unavailable"} monetary={comparison.value !== null} />
    <Copy variant="small" tone="mutedForeground">{comparison.description}</Copy>
    {!trend.hasCategorySpending && <Feedback text="No spending for this category in the months shown." />}
    {selected && <InspectChart key={months.map(({ month }) => month).join("/")} points={points} names={series}
      currency={currency} vertical reference={typicalSpending === null ? undefined : Number(typicalSpending)}
      selectedIndex={months.indexOf(selected)} onInspect={(index) => remember(months[index].month)}
      onDrill={() => drill(selected.month)} drillLabel="View category transactions for this month" />}
    {months.length > 0 && <MoneyRow title="Monthly history" expanded={expanded} onPress={() => setExpanded(!expanded)} />}
    {expanded && [...months].reverse().map((month) => <View key={month.month}>
      <MoneyRow title={formatPeriod(month.month)} status={month.isCurrentMonth ? "Incomplete" : undefined}
        amount={formatInsightMoney(month.categorySpending, currency)} accessibilityHint="View category transactions for this month"
        onPress={() => drill(month.month)} />
      <Columns>
        <View style={{ flex: 1 }}><Metric label="Total expenses" value={formatInsightMoney(month.totalExpenses, currency)} /></View>
        <View style={{ flex: 1 }}><Metric label="Actual net" value={formatInsightNet(month.actualNet, currency)} /></View>
      </Columns>
    </View>)}
  </>;
}

export function SpendingHabits({ data, categoryId, choose, followComposition, onTrendLayout, trendPending, trendFailed, retry, trendControl }: {
  data?: InsightsData; categoryId?: string; choose: (id: string) => void; followComposition: (id: string) => void;
  onTrendLayout: (event: LayoutChangeEvent) => void; trendPending: boolean; trendFailed: boolean; retry: () => void;
  trendControl: (view: ComponentRef<typeof View> | null) => void;
}) {
  const { historyDrillRef } = useFinance();
  const picker = usePicker();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [inspected, setInspected] = useState<Record<string, string>>({});
  if (!data) return null;
  const categories = data.expenseCategories;
  const category = categories.find(({ id }) => id === categoryId);
  const trend = category && data.selection.selectedCategoryId === category.id ? data.categoryTrend : null;
  const month = trend && category && inspectedCashFlowMonth(trend.months, inspected[category.id])?.month;
  if (category && month && month !== inspected[category.id]) setInspected({ ...inspected, [category.id]: month });

  function drill(targetMonth: string) {
    if (!category) return;
    historyDrillRef.current = categoryTrendFilters(targetMonth, category.id);
    router.navigate("/transactions");
  }
  return <>
    <Consistency insight={data.consistency} currency={data.currency} />
    <Composition data={data} choose={followComposition} />
    <View onLayout={onTrendLayout}>
      <Card title="Category Spending Trends">
        {categories.length === 0 ? <>
          <Feedback text="No expense categories are available." />
          <Action label="Manage expense categories" kind="navigation"
            onPress={() => router.push({ pathname: "/manage-categories", params: { type: "EXPENSE" } })} />
        </> : <Action kind="selector" fieldLabel="Expense category" controlRef={trendControl}
          compactValue={{ status: category?.isArchived ? "Archived" : undefined }}
          label={category?.name ?? "Select an expense category"}
          onPress={() => picker.open({ title: "Expense category", selected: categoryId, choose,
            options: categories.map(({ id, name, isArchived }) => ({ id, label: name, detail: isArchived ? "Archived" : undefined })) })} />}
        {categoryId && trendPending && <Feedback text="Loading category trend…" busy />}
        {categoryId && trendFailed && !trend && <Feedback text="Couldn’t load the category trend." retry={retry} />}
        {trend && category && <TrendDetails key={category.id} trend={trend} currency={data.currency}
          remembered={inspected[category.id]} remember={(monthKey) => setInspected((previous) => ({ ...previous, [category.id]: monthKey }))}
          drill={drill} expanded={historyOpen} setExpanded={setHistoryOpen} />}
      </Card>
    </View>
    {picker.sheet}
  </>;
}
