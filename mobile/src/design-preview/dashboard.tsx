import { useState } from "react";
import { View } from "react-native";

import { Action, Bar, Card, Content, Copy, Feedback, Metric, MoneyRow, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { useAppearance } from "@/theme/appearance";
import { InspectChart } from "./charts";
import { usePreview } from "./context";
import { balanceChanges, cashFlow, completedMonths, currentMonth, endingBalances, forecast, months, openingBalance, overRealized, spendBars } from "./fixtures";
import { MonthControl, ScreenState, hasPreviewData, useClassification } from "./preview-ui";

const balanceRanges = ["All time", "Current year", "Last 3 completed months", "Last 6 completed months", "Last 9 completed months",
  "Last 12 completed months", "Previous full year", "Previous 2 full years", "Previous 3 full years", "Custom inclusive range", "Custom full years"] as const;
const monthLabel = (month: string) => formatPeriod(month);
const usd = (value: string) => formatMoney(value, "USD");
const starts = { "All time": 0, "Current year": 1, "Last 3 completed months": 9,
  "Last 6 completed months": 6, "Last 9 completed months": 3, "Last 12 completed months": 0 };

export function Dashboard() {
  const scroll = useWorkspaceScroll("Dashboard");
  const { scene, data, open, goHistory, goPlanned } = usePreview();
  const classification = useClassification();
  const { palette } = useAppearance();
  const [month, setMonth] = useState(currentMonth);
  const [range, setRange] = useState<typeof balanceRanges[number]>("All time");
  const [start, setStart] = useState<string>(completedMonths[0]);
  const [end, setEnd] = useState<string>(completedMonths[completedMonths.length - 1]);
  const [year, setYear] = useState("2025");
  const [expanded, setExpanded] = useState<string>();
  const picker = usePicker();
  const isCurrent = month === currentMonth;
  const empty = scene === "Empty";
  const loaded = hasPreviewData(scene);
  const comparable = !empty && loaded && scene !== "Limited history";
  const from = starts[range as keyof typeof starts];
  const balanceMonths = range === "Custom inclusive range" ? completedMonths.filter((id) => id >= start && id <= end)
    : from === undefined ? [] : completedMonths.slice(from);
  const first = completedMonths.indexOf(balanceMonths[0]);
  const rangeStart = first === 0 ? openingBalance : endingBalances[first - 1];
  const change = balanceChanges[first]?.[balanceMonths.length - 1];
  const balancePoints = balanceMonths.map((id) => {
    const value = endingBalances[completedMonths.indexOf(id)];
    return { label: monthLabel(id), values: [Number(value)], detail: usd(value) };
  });
  const point = cashFlow[months.indexOf(month)];
  const realization = scene === "Over 100%" ? overRealized : forecast;
  const actualPoints = [
    { label: "Dec 1", values: [3600, 0], detail: "Income $3,600.00 · Expenses $0.00" },
    { label: "Dec 3", values: [3600, 2050], detail: "Income $3,600.00 · Expenses $2,050.00" },
    { label: "Dec 6", values: [4250, 2050], detail: "Income $4,250.00 · Expenses $2,050.00" },
    { label: "Dec 8", values: [4250, 2335], detail: "Income $4,250.00 · Expenses $2,335.00" },
    { label: "Dec 10", values: [4250, 2855], detail: "Income $4,250.00 · Expenses $2,855.00" },
  ];
  const pending = data.templates.filter((plan) => !plan.inactive && !data.occurrences[`${month}/${plan.id}`]);
  const recent = data.records.filter((row) => row.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  return <Content {...scroll}>
    <ScreenState />
    {data.revised && <Feedback text="Reference totals are fixed. Fictional edits appear in the lists and details." />}
    <Card title="Total Balance">
      <Copy variant="small" tone="mutedForeground">Completed months · independent of Monthly Snapshot</Copy>
      <Action label={range} onPress={() => picker.open({ title: "Total Balance range", ordered: true,
        options: balanceRanges.map((item) => ({ id: item, label: item })), selected: range, choose: (value) => setRange(value as typeof range) })} />
      {range === "Custom inclusive range" && <>
        <Copy variant="label">From</Copy><MonthControl month={start} choose={setStart} choices={completedMonths} />
        <Copy variant="label">Through</Copy><MonthControl month={end} choose={setEnd} choices={completedMonths} />
      </>}
      {range === "Custom full years" && <Action label={year} onPress={() => picker.open({ title: "Completed calendar year",
        options: ["2023", "2024", "2025"].map((id) => ({ id, label: id })), selected: year, choose: setYear })} />}
      {comparable && balancePoints.length > 0 ? <>
        <Metric hero label={`Ending balance · ${monthLabel(balanceMonths[balanceMonths.length - 1])}`} value={balancePoints[balancePoints.length - 1].detail} />
        <InspectChart key={range + start + end} points={balancePoints} names={["Ending balance"]} />
        <MoneyRow title="Starting balance" amount={usd(rangeStart)} />
        <MoneyRow title="Net change" amount={usd(change)} />
      </> : loaded && <Feedback text={empty || scene === "Limited history" ? "No completed ledger history is available in this scenario."
        : range === "Custom full years" || range.startsWith("Previous") ? "Full-year ledger values are unavailable in this reference history."
          : "This range has no completed months in the reference scenario."} />}
      <Action label="Manage balance adjustments" onPress={() => open({ kind: "adjustments" })} />
    </Card>
    <MonthControl month={month} choose={setMonth} />
    <Card title="Monthly Snapshot">
      <Copy variant="small" tone="mutedForeground">{isCurrent ? "Actual activity through Dec 10, 2026" : "Completed month"}</Copy>
      {loaded && <>
        <Metric hero label={isCurrent ? "Net left now" : "Actual monthly result"} value={empty ? "$0.00" : usd(point[2])} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
          <Metric label="Actual income" value={empty ? "$0.00" : usd(point[0])} tone="success" />
          <Metric label="Actual expenses" value={empty ? "$0.00" : usd(point[1])} />
        </View>
        <MoneyRow title="Projected end-of-month net" amount={isCurrent && !empty && scene !== "Over 100%" ? forecast.projected : "Unavailable"} />
        {isCurrent && !empty && <InspectChart points={actualPoints} names={["Actual income", "Actual expenses"]} />}
        {!isCurrent && !empty && <Feedback text="Daily reference values are unavailable for this completed month." />}
      </>}
    </Card>
    <Card title="Monthly Spendings">
      <Copy variant="small" tone="mutedForeground">Actual expenses · share of the selected month</Copy>
      {loaded && (empty ? <Feedback text="No expenses in this month." /> : !isCurrent ?
        <Feedback text="Category breakdown unavailable for this reference month." /> : spendBars.map((bar, i) => <View key={bar.id} style={{ gap: 6 }}>
          <MoneyRow title={classification.name(bar.id)} subtitle={`${bar.share} · ${expanded === bar.id ? "Collapse" : "View subcategories"}`}
            amount={bar.amount} onPress={() => setExpanded(expanded === bar.id ? undefined : bar.id)} />
          <Bar width={bar.width} color={palette.charts[i]} />
          {expanded === bar.id && <Card inset>
            {bar.children.map((sub) => <View key={sub.id} style={{ gap: 4 }}>
              <MoneyRow title={classification.sub(sub.id) ?? "Removed subcategory"} subtitle={sub.share} amount={sub.amount}
                onPress={() => goHistory(month, { type: "Expense", category: bar.id, subcategory: sub.id })} />
              <Bar width={sub.width} color={palette.charts[i]} />
            </View>)}
            <Action label="View category transactions" onPress={() => goHistory(month, { type: "Expense", category: bar.id })} />
          </Card>}
        </View>))}
    </Card>
    <Card title="Planning & Forecast">
      {scene === "Over 100%" && isCurrent ? <>
        <Feedback text="Alternate December 2026 forecast scenario. Only the realization comparison is available." />
        <Metric label="Planned-income realization" value={realization.realization} />
        <Bar width={realization.realizationWidth} />
        <Copy>{realization.received} received of {realization.planned} planned.</Copy>
      </> : isCurrent && comparable ? <>
        <Card inset>
          <Metric hero label="Safe to spend" value={forecast.safe} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
            <Metric label="Daily safe spend" value={forecast.daily} /><Metric label="Weekly safe spend" value={forecast.weekly} />
          </View>
          <Copy variant="small">22 days including today · excludes pending planned income</Copy>
        </Card>
        <MoneyRow title="Forecast remaining spend" subtitle="High confidence · six completed months" amount={forecast.remaining} />
        <Card inset title="Spending pace">
          <MoneyRow title="Current daily pace" amount={forecast.pace} /><MoneyRow title="Usual daily pace" amount={forecast.usual} />
          <Copy>{forecast.paceChange}</Copy>
        </Card>
        <Card inset title="Planned-income realization">
          <Metric label="Received vs planned" value={realization.realization} />
          <Bar width={realization.realizationWidth} /><Copy>{realization.received} received of {realization.planned} planned.</Copy>
        </Card>
      </> : loaded && <Feedback text="Forecast metrics are unavailable for this month or scenario." />}
    </Card>
    <Card title="Needs Attention">
      {loaded && (empty || !isCurrent ? <Feedback text="No attention signals for this scenario." /> : <>
        <Copy tone="warning">Overdue · Home utilities</Copy>
        <Copy>Due today · Rail allowance</Copy>
        <Copy tone="mutedForeground">Variable spending pace is {forecast.paceChange.toLowerCase()} through today, excluding active planned-bill categories.</Copy>
      </>)}
    </Card>
    <Card title="Planned Items">
      {loaded && (empty || !isCurrent ? <Feedback text="No active unhandled items shown for this scenario." /> : <>
        {(["Bill", "Income"] as const).map((type) => <View key={type}>
          <MoneyRow title={type === "Bill" ? "Bills to pay / reserved" : "Expected income"} amount={data.revised ? "See items" : type === "Bill" ? "$915.00" : "$225.00"} />
          {pending.filter((plan) => plan.type === type).map((plan) => <MoneyRow key={plan.id} title={classification.name(plan.category)}
            subtitle={`${plan.name} · Dec ${plan.day} · ${plan.status ?? "Upcoming"} · Planned`} amount={usd(plan.amount)}
            onPress={() => open({ kind: "monthly-plan", id: plan.id, month })} />)}
        </View>)}
      </>)}
      <Action label="View planned items" onPress={() => goPlanned(month)} />
    </Card>
    <Card title="Recent Transactions">
      {loaded && (empty || !recent.length ? <Feedback text="No recent transactions shown for this scenario." /> : recent.map((row, i) => <View key={row.id}>
        {(i === 0 || recent[i - 1].date !== row.date) && <Copy variant="label">{formatLocalDate(row.date)}</Copy>}
        <MoneyRow title={classification.name(row.category)} subtitle={[classification.sub(row.subcategory), row.source].filter(Boolean).join(" · ")}
          amount={usd(row.type === "Expense" ? "-" + row.amount : row.amount)} tone={row.type === "Expense" ? "destructive" : "success"}
          onPress={() => open({ kind: "transaction", id: row.id })} />
      </View>))}
      <Action label="View transactions" onPress={() => goHistory(month)} />
    </Card>
    {picker.sheet}
  </Content>;
}
