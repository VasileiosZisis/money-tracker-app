import { router } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";

import type { InsightsData } from "@/auth/account-api";
import { Action, Bar, Card, Copy, Feedback, Metric, MoneyRow, Segments, StatusLine, percentWidth, usePicker } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";
import { useFinance } from "./finance-context";
import { formatPeriod } from "./format";
import { insightsCoverage, insightsRangeLabel } from "./insights-cash-flow";
import { divergingWidths, driverPairOptions, driverWindowValue, pairedWidths, unusualTransactionsFilters, type DriversWindow } from "./insights-changes";
import { formatExactInsightMoney, formatInsightPercent, insightDecimalSign } from "./insights-spending";

type DriversInsight = InsightsData["drivers"];
type AnnualInsight = InsightsData["yearOverYear"];
type AnnualMetric = NonNullable<AnnualInsight["income"]>;
type LoadState = { failed: boolean; retry: () => void };
type ChangeRow = { categoryId: string; categoryName: string; isArchived: boolean; change: string };

function WaitForAnalysis({ failed, retry }: LoadState) {
  return failed ? <Feedback text="Couldn’t load this analysis." retry={retry} /> : <Feedback text="Loading analysis…" busy />;
}

function RangeLabels({ previous, recent }: { previous: string; recent: string }) {
  return <View style={{ gap: 4 }}>
    <Copy variant="small" tone="mutedForeground">Previous · {previous}</Copy>
    <Copy variant="small" tone="mutedForeground">Recent · {recent}</Copy>
  </View>;
}

function CategoryChanges<T extends ChangeRow>({ rows, currency, details }: {
  rows: readonly T[]; currency: string; details: (row: T) => ReactNode;
}) {
  const { palette } = useAppearance();
  const widths = divergingWidths(rows);
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, direction: "ltr" }}>
      <Copy variant="small" tone="mutedForeground" style={{ flex: 1, textAlign: "left" }}>Decrease</Copy>
      <Copy variant="small" tone="mutedForeground">0</Copy>
      <Copy variant="small" tone="mutedForeground" style={{ flex: 1, textAlign: "right" }}>Increase</Copy>
    </View>
    {rows.map((row, index) => {
      const direction = insightDecimalSign(row.change);
      return <View key={row.categoryId} style={{ gap: 5 }}>
        <MoneyRow title={row.categoryName} status={row.isArchived ? "Archived" : undefined}
          amount={formatExactInsightMoney(row.change, currency, true)} tone="foreground" />
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={{ flexDirection: "row", direction: "ltr", height: 7, backgroundColor: palette.muted, borderRadius: 4 }}>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            {direction < 0 && <View style={{ height: 7, width: percentWidth(widths[index]),
              minWidth: 1, backgroundColor: palette.charts[2] }} />}
          </View>
          <View style={{ width: 1, backgroundColor: palette.mutedForeground, marginVertical: -1 }} />
          <View style={{ flex: 1, alignItems: "flex-start" }}>
            {direction > 0 && <View style={{ height: 7, width: percentWidth(widths[index]),
              minWidth: 1, backgroundColor: palette.charts[1] }} />}
          </View>
        </View>
        {details(row)}
      </View>;
    })}
  </View>;
}

function DriversResults({ insight, currency }: { insight: DriversInsight; currency: string }) {
  const { previousStartMonth, previousEndMonth, recentStartMonth, recentEndMonth,
    previousMonthlyAverage, recentMonthlyAverage, averageMonthlyChange, categories } = insight;
  if (!insight.window) return <Feedback text="At least two tracked completed months are needed to compare spending." />;
  if (previousStartMonth === null || previousEndMonth === null || recentStartMonth === null || recentEndMonth === null
    || previousMonthlyAverage === null || recentMonthlyAverage === null || averageMonthlyChange === null) {
    return <Feedback text="The spending comparison is unavailable." />;
  }
  const direction = insightDecimalSign(averageMonthlyChange);
  return <>
    <RangeLabels previous={insightsRangeLabel(previousStartMonth, previousEndMonth)}
      recent={insightsRangeLabel(recentStartMonth, recentEndMonth)} />
    <Metric label="Change in average monthly expenses" value={formatExactInsightMoney(averageMonthlyChange, currency, true)} tone="foreground" />
    <Copy variant="small" tone="mutedForeground">{!insight.hasExpenseActivity ? "No recorded expenses in either range."
      : direction > 0 ? "Average expenses were higher in the recent range."
        : direction < 0 ? "Average expenses were lower in the recent range."
          : categories.length ? "Category changes offset each other." : "Average expenses were the same in both ranges."}</Copy>
    <MoneyRow title="Previous monthly average" amount={formatExactInsightMoney(previousMonthlyAverage, currency)} />
    <MoneyRow title="Recent monthly average" amount={formatExactInsightMoney(recentMonthlyAverage, currency)} />
    {categories.length > 0 && <CategoryChanges rows={categories} currency={currency} details={(row) => <>
      <Copy variant="small" tone="mutedForeground">Monthly averages</Copy>
      <MoneyRow title="Previous" amount={formatExactInsightMoney(row.previousMonthlyAverage, currency)} />
      <MoneyRow title="Recent" amount={formatExactInsightMoney(row.recentMonthlyAverage, currency)} />
      {row.contributionPercent !== null && <Copy variant="small" tone="mutedForeground">
        Contribution to total change · {formatInsightPercent(row.contributionPercent)}
      </Copy>}
    </>} />}
  </>;
}

export function DriversCard({ reference, insight, window, pair, chooseWindow, choosePair, currency, failed, retry }: LoadState & {
  reference?: DriversInsight; insight?: DriversInsight; window?: DriversWindow | null; pair?: string;
  chooseWindow: (window: DriversWindow) => void; choosePair: (pair: string) => void; currency: string;
}) {
  const picker = usePicker();
  const options = reference?.availableWindows.map(String) ?? [];
  const pairs = reference ? driverPairOptions(reference.availableTargetMonths) : [];
  const selected = pairs.find(({ id }) => id === pair);
  return <Card title="Drivers of change">
    {options.length > 0 && <>
      <Copy variant="label">Months per comparison range</Copy>
      <Segments options={options} value={window == null ? "" : String(window)}
        choose={(value) => chooseWindow(driverWindowValue(value))} label="Months per comparison range"
        optionLabel={(value) => `${value} ${value === "1" ? "month" : "months"} per comparison range`} />
    </>}
    {window === 1 && pairs.length > 0 && <Action kind="selector" fieldLabel="Newer month"
      compactValue={{}} label={selected?.label ?? "Select comparison month"} onPress={() => picker.open({
        title: "Newer month in comparison", options: pairs, selected: selected?.id, ordered: true, choose: choosePair,
      })} />}
    {insight ? <DriversResults insight={insight} currency={currency} /> : <WaitForAnalysis failed={failed} retry={retry} />}
    {picker.sheet}
  </Card>;
}

const findingLabels = { INCOME: "Income", TOTAL_EXPENSES: "Total expenses", MONTHLY_RESULT: "Monthly result", CATEGORY_EXPENSES: "Category expenses" };

export function UnusualMonthsCard({ data, periodControl, failed, retry }: LoadState & { data?: InsightsData; periodControl: ReactNode }) {
  const { historyDrillRef } = useFinance();
  const insight = data?.unusualMonths;
  const range = data && insightsCoverage(data.history).coveredRange;
  return <Card title="Unusual months">
    {periodControl}
    {!!range && <Copy variant="small" tone="mutedForeground">Available · {range} · {insight?.completedMonthCount} completed months</Copy>}
    {!data || !insight ? <WaitForAnalysis failed={failed} retry={retry} /> : !insight.hasSufficientHistory
      ? <Feedback text={`${insight.completedMonthCount} of ${insight.minimumHistoryMonthCount} required tracked completed months.`} />
      : insight.months.length === 0 ? <Feedback text="No unusual findings in these completed months." />
        : insight.months.map(({ month, observations }) => <Card key={month} title={formatPeriod(month)} inset>
          {observations.map((finding) => {
            const direction = finding.direction === "HIGH" ? "Higher than the historical median" : "Lower than the historical median";
            return <View key={finding.id} style={{ gap: 4 }}>
              <MoneyRow title={finding.categoryName ?? findingLabels[finding.metric]} subtitle={direction}
                status={finding.isArchivedCategory ? "Archived" : undefined} accessibilityHint={`View transactions for ${formatPeriod(month)}`}
                onPress={() => {
                  historyDrillRef.current = unusualTransactionsFilters(finding);
                  router.navigate("/transactions");
                }} />
              <MoneyRow title="Actual" amount={formatExactInsightMoney(finding.actual, data.currency, finding.metric === "MONTHLY_RESULT")} />
              <MoneyRow title="Historical median" amount={formatExactInsightMoney(finding.typical, data.currency, finding.metric === "MONTHLY_RESULT")} />
            </View>;
          })}
        </Card>)}
  </Card>;
}

function AnnualSummary({ title, metric, currency, moneyBars }: {
  title: string; metric: AnnualMetric; currency: string; moneyBars?: "income" | "expense";
}) {
  const { palette } = useAppearance();
  const values = [metric.previousTotal, metric.recentTotal];
  const widths = moneyBars && pairedWidths(metric.previousTotal, metric.recentTotal);
  return <Card title={title} inset>
    {values.map((amount, index) => <View key={index} style={{ gap: 4 }}>
      <MoneyRow title={index === 0 ? "Previous" : "Recent"}
        amount={formatExactInsightMoney(amount, currency, !moneyBars)} />
      {widths && <Bar width={widths[index]} color={palette.charts[moneyBars === "income" ? 0 : 1]} muted={index === 0}
        minimumWidth={insightDecimalSign(amount) > 0 ? 1 : undefined} />}
    </View>)}
    <MoneyRow title="Change" amount={formatExactInsightMoney(metric.change, currency, true)} tone="foreground" />
    {metric.changePercent !== null ? <Copy variant="small" tone="mutedForeground">{formatInsightPercent(metric.changePercent)} from previous year</Copy>
      : moneyBars && <Copy variant="small" tone="mutedForeground">Percentage change unavailable</Copy>}
  </Card>;
}

export function AnnualCard({ insight, currency, failed, retry }: LoadState & { insight?: AnnualInsight; currency: string }) {
  return <Card title="Year-over-year patterns">
    {!insight ? <WaitForAnalysis failed={failed} retry={retry} /> : <>
      <RangeLabels previous={insightsRangeLabel(insight.previousStartMonth, insight.previousEndMonth)}
        recent={insightsRangeLabel(insight.recentStartMonth, insight.recentEndMonth)} />
      {!insight.hasSufficientHistory
        ? <Feedback text={`${insight.completedMonthCount} of ${insight.minimumHistoryMonthCount} required tracked completed months.`} />
        : insight.income && insight.expenses && insight.result ? <>
          <AnnualSummary title="Income" currency={currency} metric={insight.income} moneyBars="income" />
          <AnnualSummary title="Expenses" currency={currency} metric={insight.expenses} moneyBars="expense" />
          <AnnualSummary title="Result" currency={currency} metric={insight.result} />
          <Copy variant="label">Category changes</Copy>
          {insight.categories.length === 0 ? <Copy tone="mutedForeground">No category spending changes between these ranges.</Copy>
            : <CategoryChanges rows={insight.categories} currency={currency} details={(row) => <>
              {row.hasPartialHistory && <StatusLine text="Partial history" />}
              {(insightDecimalSign(row.previousTotal) === 0 || insightDecimalSign(row.recentTotal) === 0) &&
                <Copy variant="small" tone="mutedForeground">Spending only in the {insightDecimalSign(row.previousTotal) === 0 ? "recent" : "previous"} range</Copy>}
              <MoneyRow title="Previous" amount={formatExactInsightMoney(row.previousTotal, currency)} />
              <MoneyRow title="Recent" amount={formatExactInsightMoney(row.recentTotal, currency)} />
              <Copy variant="small" tone="mutedForeground">{row.changePercent === null
                ? "Percentage change unavailable" : `${formatInsightPercent(row.changePercent)} from previous year`}</Copy>
            </>} />}
        </> : <Feedback text="The annual comparison is unavailable." />}
    </>}
  </Card>;
}
