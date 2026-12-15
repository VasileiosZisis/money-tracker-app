import { openPlan } from "./planned-workspace";
import { useFinance } from "./finance-context";
import { router } from "expo-router";
import { memo, useMemo, useState } from "react";
import { View } from "react-native";
import type { DashboardMonthData } from "@/auth/account-api";
import { Action, Bar, Card, Columns, Copy, Metric, MoneyRow, StatusLine } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";
import type { Palette } from "@/theme/colors";
import { formatLocalDate, formatMoney } from "./format";

type SpendRow = DashboardMonthData["spending"][number];
type Drill = (categoryId?: string, subcategoryId?: string | null) => void;
const column = { flex: 1, minWidth: 0 };
const signTone = (amount: string) => amount.startsWith("-") ? "destructive" as const : "foreground" as const;

const SpendingGroup = memo(function SpendingGroup({ category, currency, color, drill }: {
  category: SpendRow; currency: string; color: Palette["charts"][number]; drill: Drill;
}) {
  const [expanded, setExpanded] = useState(false);
  return <View style={{ gap: 6 }}>
    <MoneyRow title={category.name} subtitle={`${category.share}% of expenses`} amount={formatMoney(category.amount, currency)}
      expanded={expanded}
      accessibilityHint={expanded ? "Collapses subcategories" : "Expands subcategories"}
      onPress={() => setExpanded(!expanded)} />
    <Bar width={Number(category.share)} color={color} />
    {expanded && <Card inset>
      {category.id && <Action label="View category transactions" kind="text" onPress={() => drill(category.id!)} />}
      {category.subcategories.map((subcategory) => <View key={subcategory.id ?? (subcategory.drillable ? "none" : "unavailable")} style={{ gap: 5 }}>
        <MoneyRow title={subcategory.name} subtitle={`${subcategory.share}% of category`} amount={formatMoney(subcategory.amount, currency)}
          onPress={category.id && subcategory.drillable ? () => drill(category.id!, subcategory.id) : undefined}
          accessibilityHint={category.id && subcategory.drillable ? "Opens matching transactions" : undefined} />
        <Bar width={Number(subcategory.share)} color={color} muted />
      </View>)}
    </Card>}
  </View>;
});

export const MonthlySpendings = memo(function MonthlySpendings({ data, drill }: { data: DashboardMonthData; drill: Drill }) {
  const { palette } = useAppearance();
  return <Card title="Monthly Spendings">
    <Metric label="Total recorded expenses" value={formatMoney(data.actualExpense, data.currency)} />
    {data.spending.length === 0 && <Copy tone="mutedForeground">No expenses recorded for this month.</Copy>}
    {data.spending.map((category, index) => <SpendingGroup key={category.id ?? "unavailable"} category={category}
      currency={data.currency} color={palette.charts[index % palette.charts.length]} drill={drill} />)}
  </Card>;
});

export const PlanningForecast = memo(function PlanningForecast({ data }: { data: DashboardMonthData }) {
  const { currency, forecast, pace, realization, monthRelation, remainingDays } = data;
  const confidence = forecast.confidence[0].toUpperCase() + forecast.confidence.slice(1);
  const paceLabel = pace.direction === "above" ? "Above usual pace" : pace.direction === "below" ? "Below usual pace" : "On pace";
  return <Card title="Planning & Forecast">
    <Card inset="tinted">
      <Metric hero label="Safe to spend" value={formatMoney(forecast.safeToSpend, currency)} tone={signTone(forecast.safeToSpend)} />
      <Columns>
        <View style={column}><Metric label="Daily safe spend" value={formatMoney(forecast.dailySafeSpend, currency)}
          tone={signTone(forecast.dailySafeSpend)} /></View>
        <View style={column}><Metric label="Weekly safe spend" value={formatMoney(forecast.weeklySafeSpend, currency)}
          tone={signTone(forecast.weeklySafeSpend)} /></View>
      </Columns>
      <Copy variant="small" tone="mutedForeground">{monthRelation === "current"
        ? `${remainingDays} days left after today. Estimates include today (${forecast.dailyDays} days, up to ${forecast.weeklyDays} for the weekly amount).`
        : monthRelation === "past" ? "The month has ended. Daily and weekly amounts are zero."
          : `The month has not started. Estimates cover ${forecast.dailyDays} days, up to ${forecast.weeklyDays} for the weekly amount.`}</Copy>
    </Card>
    <Metric label="Forecast remaining spend" value={formatMoney(forecast.remainingSpend, currency)} />
    {monthRelation !== "past" && <Copy variant="small" tone="mutedForeground">{confidence} confidence · {
      forecast.source === "trailing-history" ? `${forecast.monthsUsed.length} usable history months`
        : forecast.source === "current-month-run-rate" ? "Based on the current month’s spending rate" : "No usable variable spending history"
    }</Copy>}
    <Copy variant="small" tone="mutedForeground">Expected income affects projected net. Safe to spend is an estimate based on recorded money and remaining spending.</Copy>
    <Card inset>
      <Copy variant="label" accessibilityRole="header">Spending pace</Copy>
      {pace.direction === "unavailable" ? <Copy tone="mutedForeground">{monthRelation === "future"
        ? "Spending pace is available after the month starts." : "No usable history for a comparison."}</Copy>
        : <Copy>{paceLabel} · {pace.difference?.replace(/^-/, "")}%</Copy>}
      {monthRelation !== "future" && <Columns>
        <View style={column}><Metric label="Current daily pace" value={formatMoney(pace.current, currency, undefined, 4)} /></View>
        <View style={column}>{pace.usual === null ? <Copy variant="small" tone="mutedForeground">Usual daily pace unavailable</Copy>
          : <Metric label="Usual daily pace" value={formatMoney(pace.usual, currency, undefined, 4)} />}</View>
      </Columns>}
      <Copy variant="small" tone="mutedForeground">Excludes categories with active planned bills.</Copy>
    </Card>
    <Card inset>
      <Copy variant="label" accessibilityRole="header">Planned-income realization</Copy>
      {realization.percentage === null ? <Copy tone="mutedForeground">{realization.status === "not-started"
        ? "Not started · Future month" : "Unavailable · No active planned income"}</Copy>
        : <>
          <Copy variant="heading">{realization.percentage}% received</Copy>
          <Bar width={Number(realization.percentage)} />
        </>}
      {realization.status !== "unavailable" && <Columns>
        <View style={column}><Metric label="Actual received" value={formatMoney(realization.actual, currency)} /></View>
        <View style={column}><Metric label="Total planned" value={formatMoney(realization.planned, currency)} /></View>
      </Columns>}
    </Card>
  </Card>;
});

export const NeedsAttention = memo(function NeedsAttention({ items, month }: { items: DashboardMonthData["attention"]; month: string }) {
  return <Card title="Needs Attention">
    {items.length === 0 && <StatusLine text="Nothing needs attention for this month." tone="success" />}
    {items.map(({ type, title, description, tone, plan }, index) => <Card inset key={type + index}>
      <StatusLine text={title} tone={tone === "danger" ? "destructive" : tone === "info" ? "mutedForeground" : tone} />
      <Copy variant="small">{description}</Copy>
      {plan && <Action label="View planned item" kind="text" onPress={() => openPlan(plan.type, plan.id, month)} />}
    </Card>)}
  </Card>;
});

const statuses = { upcoming: "Upcoming", "due-today": "Today", overdue: "Overdue", passed: "Passed" } as const;

function PlannedGroup({ group, kind, currency, past, month }: {
  group: DashboardMonthData["plannedBills"]; kind: "bills" | "income"; currency: string; past: boolean; month: string;
}) {
  return <Card inset>
    <Copy variant="label" accessibilityRole="header">Planned {kind}</Copy>
    {group.state === "no-active-plans" ? <Copy tone="mutedForeground">No active planned {kind}.</Copy>
      : group.state === "all-handled" ? <Copy tone="mutedForeground">All active items handled for this month.</Copy>
        : <>
          <Metric label={past ? "Unhandled amount" : kind === "bills" ? "Reserved for pending bills" : "Pending income"}
            value={formatMoney(group.total, currency)} />
          {group.items.map((row) => <MoneyRow key={row.id} title={row.category}
            subtitle={[row.name, row.subcategory, formatLocalDate(row.localDate)].filter(Boolean).join(" · ")}
            amount={formatMoney(row.amount, currency)} status={statuses[row.status]}
            onPress={() => openPlan(kind === "bills" ? "BILL" : "INCOME", row.id, month)}
            statusTone={row.status === "overdue" ? "destructive" : row.status === "due-today" ? "warning" : "mutedForeground"} />)}
        </>}
  </Card>;
}

export const PlannedItems = memo(function PlannedItems({ data }: { data: DashboardMonthData }) {
  const { planningDrillRef } = useFinance();
  return <Card title="Planned Items" trailing={<Action label="View all" accessibilityLabel="View all planned items for the selected month"
    kind="text" onPress={() => { planningDrillRef.current = data.month; router.navigate("/planned"); }} />}>
    <PlannedGroup group={data.plannedBills} kind="bills" currency={data.currency} past={data.monthRelation === "past"} month={data.month} />
    <PlannedGroup group={data.plannedIncome} kind="income" currency={data.currency} past={data.monthRelation === "past"} month={data.month} />
  </Card>;
});

export const RecentTransactions = memo(function RecentTransactions({ items, currency, drill }: {
  items: DashboardMonthData["recent"]; currency: string; drill: Drill;
}) {
  const groups = useMemo(() => {
    const dates = new Map<string, DashboardMonthData["recent"]>();
    for (const item of items) {
      const entries = dates.get(item.localDate) ?? [];
      entries.push(item);
      dates.set(item.localDate, entries);
    }
    return [...dates];
  }, [items]);
  return <Card title="Recent Transactions" trailing={<Action label="View all" accessibilityLabel="View all transactions for the selected month"
    kind="text" onPress={() => drill()} />}>
    {groups.length === 0 && <Copy tone="mutedForeground">No transactions recorded for this month.</Copy>}
    {groups.map(([date, rows]) => <View key={date} style={{ gap: 2 }}>
      <Copy variant="small" tone="mutedForeground" accessibilityRole="header">{formatLocalDate(date)}</Copy>
      {rows.map((row) => <MoneyRow key={row.id} title={row.category}
        subtitle={[row.subcategory, row.source].filter(Boolean).join(" · ")}
        tone={row.type === "INCOME" ? "success" : "destructive"} icon={row.type === "INCOME" ? "income" : "expense"}
        amount={row.type === "INCOME" ? "+" + formatMoney(row.amount, currency) : formatMoney("-" + row.amount, currency)}
        onPress={() => router.push({ pathname: "/transaction-detail", params: { id: row.id } })} />)}
    </View>)}
  </Card>;
});
