import { memo, useMemo, useRef, useState, type ComponentRef } from "react";
import { Keyboard, View, type TextInput } from "react-native";
import type { DashboardBalanceData, DashboardMonthData } from "@/auth/account-api";
import { balanceRanges, type BalanceRange } from "@/auth/dashboard-contract";
import { chartMonth, InspectChart } from "@/components/financial-chart";
import { FormScrollView } from "@/components/form-scroll";
import {
  Action, Card, Columns, Copy, Field, Metric, Segments, SelectionSheet, usePicker,
} from "@/components/native-ui";
import { adjacentMonth, formatMoney, formatPeriod } from "./format";
import { validateCustomBalanceRange } from "./balance-range-draft";

const balanceSeries = ["Ending balance"] as const;
const cashflowSeries = ["Actual income", "Actual expenses"] as const;
const modes = ["Months", "Years"] as const;
const compactRangeLabels: Record<BalanceRange["balanceRange"], string> = {
  "all-time": "All time", "current-year": "Current year", "last-3-months": "Last 3 months",
  "last-6-months": "Last 6 months", "last-9-months": "Last 9 months", "last-12-months": "Last 12 months",
  "previous-1-year": "Previous year", "previous-2-years": "Previous 2 years", "previous-3-years": "Previous 3 years", custom: "Custom range",
};
const signedTone = (amount: string) => amount.startsWith("-") ? "destructive" as const : "foreground" as const;
const twoDates = (start: string, end: string) => start === end ? formatPeriod(start) : `${formatPeriod(start)} – ${formatPeriod(end)}`;

export function BalanceRangeControl({ range, setRange, currentMonth, stacked }: {
  range: BalanceRange; setRange: (range: BalanceRange) => void; currentMonth: string; stacked: boolean;
}) {
  const picker = usePicker();
  const [custom, setCustom] = useState(false);
  const [mode, setMode] = useState<typeof modes[number]>("Months");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const startField = useRef<ComponentRef<typeof TextInput>>(null);
  const endField = useRef<ComponentRef<typeof TextInput>>(null);
  const latest = adjacentMonth(currentMonth, -1);
  const latestFullYear = String(Number(currentMonth.slice(0, 4)) - 1).padStart(4, "0");
  const label = balanceRanges.find(([key]) => key === range.balanceRange)?.[1] ?? "All time";
  const errors = showErrors ? validateCustomBalanceRange(start, end, mode === "Years" ? latestFullYear : latest, mode) : undefined;

  function open() {
    picker.open({ title: "Total Balance range", ordered: true, searchable: false, selected: range.balanceRange,
      options: balanceRanges.map(([id, label]) => ({ id, label })), choose: (key) => {
        const preset = balanceRanges.find(([id]) => id === key)?.[0];
        if (preset === "custom") {
          setMode(range.balanceMode === "years" ? "Years" : "Months");
          setStart(range.balanceStart ?? latest);
          setEnd(range.balanceEnd ?? latest);
          setShowErrors(false);
          setCustom(true);
        } else if (preset) setRange({ balanceRange: preset });
      } });
  }

  function apply() {
    const years = mode === "Years";
    const invalid = validateCustomBalanceRange(start, end, years ? latestFullYear : latest, mode);
    if (invalid.start || invalid.end) {
      setShowErrors(true);
      requestAnimationFrame(() => (invalid.start ? startField : endField).current?.focus());
      return;
    }
    Keyboard.dismiss();
    setRange({ balanceRange: "custom", balanceMode: years ? "years" : "months", balanceStart: start, balanceEnd: end });
    setCustom(false);
  }

  return <View style={stacked ? undefined : { width: range.balanceRange === "all-time" ? 108 : 156 }}>
    <Action label={compactRangeLabels[range.balanceRange]} accessibilityLabel={`Total Balance range, ${label}`} kind="selector" onPress={open} />
    {picker.sheet}
    {custom && <SelectionSheet title="Custom balance range" close={() => setCustom(false)} keyboardForm
      footer={<Action label="Apply range" kind="primary" onPress={apply} />}>
      <FormScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Segments label="Custom range unit" options={modes} value={mode} choose={(next) => {
          if (next === mode) return;
          setMode(next);
          setShowErrors(false);
          setStart(next === "Years" ? latestFullYear : latest);
          setEnd(next === "Years" ? latestFullYear : latest);
        }} />
        <Field label={mode === "Years" ? "Start year (YYYY)" : "Start month (YYYY-MM)"} value={start}
          inputRef={startField} error={errors?.start} onChangeText={setStart} autoCapitalize="none" autoCorrect={false} maxLength={mode === "Years" ? 4 : 7} />
        <Field label={mode === "Years" ? "End year (YYYY)" : "End month (YYYY-MM)"} value={end}
          inputRef={endField} error={errors?.end} onChangeText={setEnd} autoCapitalize="none" autoCorrect={false} maxLength={mode === "Years" ? 4 : 7} />
      </FormScrollView>
    </SelectionSheet>}
  </View>;
}

export const TotalBalanceContents = memo(function TotalBalanceContents({ data }: { data: DashboardBalanceData }) {
  const { currency, summary, period } = data;
  const points = useMemo(() => (summary?.points ?? []).map(({ month, amount }) => ({
    label: formatPeriod(month), tickLabel: chartMonth(month), values: [Number(amount)], detail: formatMoney(amount, currency),
  })), [currency, summary]);

  if (!summary || !period) {
    return <Copy tone="mutedForeground">{data.emptyReason === "NO_COMPLETED_HISTORY"
      ? "No completed financial history yet. Recorded activity or adjustments in completed months will appear here."
      : "This range contains no completed months. Choose another range."}</Copy>;
  }
  const periodKey = period.startMonth + period.endMonth;
  return <>
    <Metric hero label="Ending balance" value={formatMoney(summary.endingBalance, currency)} tone={signedTone(summary.endingBalance)} />
    <Copy variant="small" tone="mutedForeground">{twoDates(period.startMonth, period.endMonth)} · Completed months</Copy>
    {data.earliestActivityMonth && period.endMonth < data.earliestActivityMonth
      ? <Copy tone="mutedForeground">No recorded history in this range. First recorded activity is in {formatPeriod(data.earliestActivityMonth)}.</Copy>
      : <InspectChart key={periodKey} points={points} names={balanceSeries} currency={currency} showLegend={false} />}
    {!data.hasActivityInPeriod && data.earliestActivityMonth && period.startMonth >= data.earliestActivityMonth &&
      <Copy variant="small" tone="mutedForeground">No activity in this range. The starting balance carries forward.</Copy>}
    <Columns>
      <View style={column}><Metric label="Starting balance" value={formatMoney(summary.startingBalance, currency)} /></View>
      <View style={column}><Metric label="Net change" tone={signedTone(summary.netChange)}
        value={(summary.netChange === "0.00" || summary.netChange.startsWith("-") ? "" : "+") + formatMoney(summary.netChange, currency)} /></View>
    </Columns>
  </>;
});

export const MonthlySnapshot = memo(function MonthlySnapshot({ data }: { data: DashboardMonthData }) {
  const { currency, monthRelation, month, cashflow } = data;
  const points = useMemo(() => cashflow.map(({ day, income, expense }) => {
    const incomeValue = formatMoney(income, currency);
    const expenseValue = expense === null ? "Not available" : formatMoney(expense, currency);
    return {
      label: `Day ${day}`, tickLabel: String(day), values: [Number(income), expense === null ? null : Number(expense)],
      detail: `Income ${incomeValue} · Expenses ${expenseValue}`,
      exact: [{ label: "Income through this day", value: incomeValue }, { label: "Expenses through this day", value: expenseValue }],
    };
  }), [cashflow, currency]);

  return <Card title="Monthly Snapshot" compact>
    <Metric hero label="Net left now" value={formatMoney(data.netLeft, currency)} tone={signedTone(data.netLeft)} />
    <Columns>
      <View style={column}><Metric label="Actual income" value={formatMoney(data.actualIncome, currency)} tone="success" /></View>
      <View style={column}><Metric label="Actual expenses" value={formatMoney(data.actualExpense, currency)} /></View>
    </Columns>
    <Card inset><Metric label="Projected end-of-month net" value={formatMoney(data.forecast.projectedNet, currency)}
      tone={signedTone(data.forecast.projectedNet)} /></Card>
    {monthRelation === "past" && <Copy variant="small" tone="mutedForeground">Completed month. The forecast reflects recorded results.</Copy>}
    {monthRelation === "current" && <Copy variant="small" tone="mutedForeground">
      Totals include all recorded dates. The expense line and the forecast’s recorded inputs stop at today.
    </Copy>}
    {monthRelation === "future" && <Copy variant="small" tone="mutedForeground">
      Future month. Recorded totals can include future-dated transactions. The cumulative chart starts when the month begins.
    </Copy>}
    {data.actualIncome === "0.00" && data.actualExpense === "0.00" && <Copy tone="mutedForeground">No transactions recorded for this month.</Copy>}
    <Copy variant="label" accessibilityRole="header">Cumulative cashflow</Copy>
    <InspectChart key={month} points={points} names={cashflowSeries} currency={currency} semanticMoney
      initialIndex={monthRelation === "current" ? data.elapsedDays - 1 : undefined} />
  </Card>;
});

const column = { flex: 1, minWidth: 0 };
