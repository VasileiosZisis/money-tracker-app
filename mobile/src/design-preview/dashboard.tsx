import { useState } from "react";
import { View } from "react-native";

import { Action, Bar, Card, Columns, Content, Copy, Feedback, Metric, MoneyRow, StatusLine, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { useAppearance } from "@/theme/appearance";
import { chartMonth, InspectChart } from "./charts";
import { usePreview } from "./context";
import { balanceChanges, cashFlow, completedMonths, currentMonth, endingBalances, forecast, fullYearChanges, fullYearLedger, months, openingBalance, overRealized, spendBars } from "./fixtures";
import { fixturePlanStatus, previewLocalDate } from "./preview-model";
import { MonthControl, ScreenState, hasPreviewData, useClassification } from "./preview-ui";
import { signed } from "./transactions";

const balanceRanges = ["All time", "Current year", "Last 3 completed months", "Last 6 completed months", "Last 9 completed months",
  "Last 12 completed months", "Previous full year", "Previous 2 full years", "Previous 3 full years", "Custom inclusive range", "Custom full years"] as const;
const monthLabel = (month: string) => formatPeriod(month);
const usd = (value: string) => formatMoney(value, "USD");
type LedgerYear = keyof typeof fullYearLedger;
const ledgerYears = Object.keys(fullYearLedger) as LedgerYear[];
const ledgerStart = { "Previous full year": "2025", "Previous 2 full years": "2024", "Previous 3 full years": "2023" } as const;
const starts = { "All time": 0, "Current year": 1, "Last 3 completed months": 9,
  "Last 6 completed months": 6, "Last 9 completed months": 3, "Last 12 completed months": 0 };
const forecastExamples = {
  Reference: { ...forecast, confidence: "High confidence · six completed months" },
  Positive: { ...forecast, safe: "$165.00", daily: "$7.50", weekly: "$52.50", remaining: "$1,230.00",
    projected: "$390.00", usual: "$15.00", paceChange: "493.3% above usual", confidence: "Medium confidence · three completed months" },
  "Break-even": { ...forecast, safe: "$0.00", daily: "$0.00", weekly: "$0.00", remaining: "$1,395.00",
    projected: "$225.00", usual: "$22.86", paceChange: "289.4% above usual", confidence: "Low confidence · one completed month" },
} as const;

export function Dashboard() {
  const scroll = useWorkspaceScroll("Dashboard");
  const { scene, data, open, goHistory, goPlanned } = usePreview();
  const classification = useClassification();
  const { palette } = useAppearance();
  const [month, setMonth] = useState(currentMonth);
  const [range, setRange] = useState<typeof balanceRanges[number]>("All time");
  const [start, setStart] = useState<string>(completedMonths[0]);
  const [end, setEnd] = useState<string>(completedMonths[completedMonths.length - 1]);
  const [startYear, setStartYear] = useState<LedgerYear>("2023");
  const [endYear, setEndYear] = useState<LedgerYear>("2025");
  const [showAnnualLedger, setShowAnnualLedger] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [forecastExample, setForecastExample] = useState<keyof typeof forecastExamples>("Reference");
  const picker = usePicker();
  const isCurrent = month === currentMonth;
  const empty = scene === "Empty";
  const loaded = hasPreviewData(scene);
  const comparable = !empty && loaded && scene !== "Limited history";
  const annual = range === "Custom full years" || range.startsWith("Previous");
  const firstYear = range === "Custom full years" ? startYear : ledgerStart[range as keyof typeof ledgerStart];
  const lastYear = range === "Custom full years" ? endYear : "2025";
  const from = starts[range as keyof typeof starts];
  const balanceMonths = range === "Custom inclusive range" ? completedMonths.filter((id) => id >= start && id <= end)
    : from === undefined ? [] : completedMonths.slice(from);
  const first = completedMonths.indexOf(balanceMonths[0]);
  const rangeStart = annual ? fullYearLedger[firstYear].opening : first === 0 ? openingBalance : endingBalances[first - 1];
  const annualKey = `${firstYear}/${lastYear}` as keyof typeof fullYearChanges;
  const change = annual ? fullYearChanges[annualKey] : balanceChanges[first]?.[balanceMonths.length - 1];
  const balanceSeries = annual && showAnnualLedger ?
    ledgerYears.filter((year) => year >= firstYear && year <= lastYear).flatMap((year) =>
      fullYearLedger[year].monthly.map((value, i) => ({ id: year + "-" + String(i + 1).padStart(2, "0"), value }))) :
    balanceMonths.map((id) => ({ id, value: endingBalances[completedMonths.indexOf(id)] }));
  const balancePoints = balanceSeries.map(({ id, value }) => {
    return { label: monthLabel(id), tickLabel: chartMonth(id), values: [Number(value)], detail: usd(value) };
  });
  const point = cashFlow[months.indexOf(month)];
  const realization = scene === "Over 100%" ? overRealized : forecast;
  const outlook = forecastExamples[forecastExample];
  const actualPoints = [
    ["Dec 1", "3600.00", "0.00"], ["Dec 2", "3600.00", "370.00"], ["Dec 3", "3600.00", "2050.00"],
    ["Dec 4", "3600.00", "2050.00"], ["Dec 5", "3600.00", "2050.00"], ["Dec 6", "4250.00", "2050.00"],
    ["Dec 7", "4250.00", "2050.00"], ["Dec 8", "4250.00", "2335.00"], ["Dec 9", "4250.00", "2335.00"],
    ["Dec 10", "4250.00", "2855.00"],
  ].map(([label, income, expenses]) => ({ label, values: [Number(income), Number(expenses)],
    detail: `Income ${usd(income)} · Expenses ${usd(expenses)}`,
    exact: [{ label: "Income", value: usd(income) }, { label: "Expenses", value: usd(expenses) }] }));
  const localDate = previewLocalDate(data.zone);
  const pending = data.templates.filter((plan) => !plan.inactive && !data.occurrences[`${month}/${plan.id}`])
    .map((plan) => ({ ...plan, status: fixturePlanStatus(month, plan.day, localDate) }))
    .sort((a, b) => Number(a.day) - Number(b.day));
  const byType = (status: string) => (["Bill", "Income"] as const).flatMap((type) =>
    pending.filter((plan) => plan.status === status && plan.type === type).map((plan) => `${status} · ${plan.name}`));
  const dueSoon = pending.flatMap((plan) => {
    const days = Number(plan.day) - Number(localDate.slice(-2));
    if (plan.type !== "Bill" || plan.status !== "Upcoming" || days < 1 || days > 3) return [];
    return [`${plan.name} is due ${days === 1 ? "tomorrow" : `in ${days} days`}`];
  });
  const attention = [
    ...byType("Overdue"),
    ...(comparable && scene !== "Over 100%" && forecastExample === "Reference" ? [`Safe to spend is ${outlook.safe}`] : []),
    ...byType("Due today"), ...dueSoon,
    ...(comparable && scene !== "Over 100%" ? [`Variable spending pace was ${outlook.paceChange.toLowerCase()} through Dec 10.`] : []),
    ...(comparable && !data.revised && scene !== "Over 100%" && forecastExample === "Reference" ? ["$225.00 expected income is excluded from safe to spend."] : []),
    ...(comparable && scene !== "Over 100%" && forecastExample === "Break-even" ? [outlook.confidence] : []),
  ].slice(0, 6);
  const recent = data.records.filter((row) => row.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const adjustments = <Action kind="text" label="Adjustments" accessibilityLabel="Balance adjustments"
    onPress={() => open({ kind: "adjustments" })} />;
  return <Content {...scroll}>
    <ScreenState />
    {data.revised && <Feedback text="Reference totals are fixed. Fictional edits appear in the lists and details." />}
    <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Overview</Copy>
    <Card compact title="Total Balance" trailing={<Action label={range} icon="down" kind="text" onPress={() => picker.open({ title: "Total Balance range", ordered: true,
        options: balanceRanges.map((item) => ({ id: item, label: item })), selected: range, choose: (value) => setRange(value as typeof range) })} />}>
      {range === "Custom inclusive range" && <>
        <Copy variant="label">From</Copy><MonthControl month={start} choose={setStart} choices={completedMonths} />
        <Copy variant="label">Through</Copy><MonthControl month={end} choose={setEnd} choices={completedMonths} />
      </>}
      {annual && comparable && <Action kind="text" label={showAnnualLedger ? "Use reference ledger" : "Show alternate full-year ledger"}
        onPress={() => setShowAnnualLedger(!showAnnualLedger)} />}
      {range === "Custom full years" && showAnnualLedger && comparable && <Columns>
        <View style={{ flex: 1 }}><Action kind="selector" fieldLabel="From" label={startYear} onPress={() => picker.open({
          title: "Starting calendar year", ordered: true, options: ledgerYears.map((id) => ({ id, label: id })),
          selected: startYear, choose: (value) => setStartYear(value as LedgerYear) })} /></View>
        <View style={{ flex: 1 }}><Action kind="selector" fieldLabel="Through" label={endYear} onPress={() => picker.open({
          title: "Ending calendar year", ordered: true, options: ledgerYears.map((id) => ({ id, label: id })),
          selected: endYear, choose: (value) => setEndYear(value as LedgerYear) })} /></View>
      </Columns>}
      {comparable && balancePoints.length > 0 ? <>
        {annual && <Copy variant="small" tone="mutedForeground">Alternate fictional ledger · completed calendar years</Copy>}
        <Metric size="summary" label={`Ending balance · ${balancePoints[balancePoints.length - 1].label}`} value={balancePoints[balancePoints.length - 1].detail} />
        <InspectChart key={range + start + end + startYear + endYear} points={balancePoints} names={["Ending balance"]} showLegend={false} />
        <Columns><View style={{ flex: 1 }}><Metric label="Starting balance" value={usd(rangeStart)} /></View>
          <View style={{ flex: 1 }}><Metric label="Net change" value={usd(change)} /></View>{adjustments}</Columns>
      </> : loaded && <Feedback text={empty || scene === "Limited history" ? "No completed ledger history is available in this scenario."
        : annual ? showAnnualLedger ? "Choose an ending year on or after the starting year." : "Full-year ledger values are unavailable in this reference history."
          : "This range has no completed months in the reference scenario."} />}
      {(!comparable || balancePoints.length === 0) && adjustments}
    </Card>
    <MonthControl month={month} choose={setMonth} />
    <Card compact title="Monthly Snapshot">
      {loaded && <>
        <Metric hero label={isCurrent ? "Net left now" : "Actual monthly result"} value={empty ? "$0.00" : usd(point[2])} />
        <Copy variant="small" tone="mutedForeground">{isCurrent ? "Actual activity through Dec 10, 2026" : "Completed month"}</Copy>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
          <Metric label="Actual income" value={empty ? "$0.00" : usd(point[0])} tone="success" />
          <Metric label="Actual expenses" value={empty ? "$0.00" : usd(point[1])} />
        </View>
        <MoneyRow title="Projected end-of-month net" tone="foreground" amount={isCurrent && comparable && scene !== "Over 100%" ? outlook.projected : "Unavailable"} />
        {isCurrent && !empty && <InspectChart points={actualPoints} names={["Actual income", "Actual expenses"]} semanticMoney />}
        {!isCurrent && !empty && <Feedback text="Daily reference values are unavailable for this completed month." />}
      </>}
    </Card>
    <Card title="Monthly Spendings">
      {loaded && <Metric label="Total actual expenses" value={empty ? "$0.00" : usd(point[1])} />}
      {loaded && (empty ? <Feedback text="No expenses in this month." /> : !isCurrent ?
        <Feedback text="Category breakdown unavailable for this reference month." /> : [...spendBars].sort((a, b) => b.width - a.width).map((bar, i) => <View key={bar.id} style={{ gap: 6 }}>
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
    <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Outlook</Copy>
    <Card title="Planning & Forecast">
      {scene === "Over 100%" && isCurrent ? <>
        <Feedback text="Alternate December 2026 forecast scenario. Only the realization comparison is available." />
        <Metric label="Planned-income realization" value={realization.realization} monetary={false} />
        <Bar width={realization.realizationWidth} />
        <Copy>{realization.received} received of {realization.planned} planned.</Copy>
      </> : isCurrent && comparable ? <>
        <Action kind="selector" fieldLabel="Fictional forecast" label={forecastExample}
          onPress={() => picker.open({ title: "Fictional forecast", options: Object.keys(forecastExamples).map((id) => ({ id, label: id })),
            selected: forecastExample, choose: (id) => setForecastExample(id as keyof typeof forecastExamples), searchable: false, ordered: true })} />
        <Card inset={forecastExample === "Positive" ? "tinted" : true}>
          <Metric hero label="Safe to spend" value={outlook.safe} />
          <Columns><View style={{ flex: 1 }}><Metric label="Daily safe spend" value={outlook.daily} /></View>
            <View style={{ flex: 1 }}><Metric label="Weekly safe spend" value={outlook.weekly} /></View></Columns>
          <Copy variant="small">22 days including today · excludes pending planned income</Copy>
        </Card>
        <MoneyRow title="Forecast remaining spend" subtitle={outlook.confidence} amount={outlook.remaining} />
        {forecastExample !== "Reference" && <Copy variant="small" tone="mutedForeground">Alternate fictional forecast assumptions</Copy>}
        <Card inset title="Spending pace">
          <MoneyRow title="Current daily pace" amount={outlook.pace} /><MoneyRow title="Usual daily pace" amount={outlook.usual} />
          <Copy>{outlook.paceChange}</Copy>
        </Card>
        <Card inset title="Planned-income realization">
          <Metric label="Received vs planned" value={realization.realization} monetary={false} />
          <Bar width={realization.realizationWidth} /><Copy>{realization.received} received of {realization.planned} planned.</Copy>
        </Card>
      </> : loaded && <Feedback text="Forecast metrics are unavailable for this month or scenario." />}
    </Card>
    <Card title="Needs Attention">
      {loaded && (empty || !isCurrent ? <Feedback text="No attention signals for this scenario." /> : <>
        {attention.length ? attention.map((text) => <StatusLine key={text} text={text}
          tone={text.startsWith("Overdue") || text.startsWith("Safe to spend is") ? "warning" : undefined} />) :
          <Feedback text="No attention signals for this scenario." />}
      </>)}
    </Card>
    <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Activity</Copy>
    <Card title="Planned Items">
      {loaded && (empty || !isCurrent ? <Feedback text="No active unhandled items shown for this scenario." /> : <>
        {(["Bill", "Income"] as const).map((type) => <View key={type}>
          <MoneyRow title={type === "Bill" ? "Bills to pay / reserved" : "Expected income"} amount={data.revised ? "See items" : type === "Bill" ? "$915.00" : "$225.00"} />
          {pending.filter((plan) => plan.type === type).map((plan) => <MoneyRow key={plan.id} title={classification.name(plan.category)}
            subtitle={`${plan.name} · Dec ${plan.day}`} status={plan.status ?? "Upcoming"} icon="planned" amount={usd(plan.amount)}
            onPress={() => open({ kind: "monthly-plan", id: plan.id, month })} />)}
        </View>)}
      </>)}
      <Action label="View planned items" onPress={() => goPlanned(month)} />
    </Card>
    <Card title="Recent Transactions">
      {loaded && (empty || !recent.length ? <Feedback text="No recent transactions shown for this scenario." /> : recent.map((row, i) => <View key={row.id}>
        {(i === 0 || recent[i - 1].date !== row.date) && <Copy variant="label">{formatLocalDate(row.date)}</Copy>}
        <MoneyRow title={classification.name(row.category)} subtitle={[classification.sub(row.subcategory), row.source].filter(Boolean).join(" · ")}
          icon={row.type === "Expense" ? "expense" : "income"}
          amount={signed(row)} tone={row.type === "Expense" ? "destructive" : "success"}
          onPress={() => open({ kind: "transaction", id: row.id })} />
      </View>))}
      <Action label="View transactions" onPress={() => goHistory(month)} />
    </Card>
    {picker.sheet}
  </Content>;
}
