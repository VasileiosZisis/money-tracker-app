import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { Action, Bar, Card, Content, Copy, Feedback, Metric, MoneyRow, Segments, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { formatMoney, formatPeriod } from "@/finance/format";
import { useAppearance } from "@/theme/appearance";
import { DivergingBar, InspectChart, RangeGraphic } from "./charts";
import { usePreview } from "./context";
import { cashFlow, completedMonths, currentMonth, months, statistics, trend } from "./fixtures";
import { hasPreviewData, ScreenState, useClassification } from "./preview-ui";

const periods = ["3", "6", "12"] as const;
type Period = typeof periods[number];
const sections = ["Cash flow", "Spending habits", "Changes"] as const;
const usd = (value: string) => formatMoney(value, "USD");
const composition = {
  "3": [["home", "$5,040.00", "45.2%", 45.2], ["food", "$1,609.00", "14.4%", 14.4], ["travel", "$1,010.00", "9.1%", 9.1], ["transport", "$3,501.00", "31.4%", 31.4]],
  "6": [["home", "$10,080.00", "44.1%", 44.1], ["food", "$2,699.00", "11.8%", 11.8], ["travel", "$3,000.00", "13.1%", 13.1], ["transport", "$7,081.00", "31.0%", 31]],
  "12": [["home", "$20,160.00", "45.7%", 45.7], ["food", "$5,371.00", "12.2%", 12.2], ["travel", "$5,190.00", "11.8%", 11.8], ["transport", "$13,379.00", "30.3%", 30.3]],
} as const;
const driverFixtures = {
  "1": { previous: "$3,600.00", recent: "$4,260.00", change: "+$660.00",
    rows: [["transport", "+$540.00", "81.8%", 100, true], ["food", "+$90.00", "13.6%", 17, true], ["travel", "+$30.00", "4.5%", 6, true]] },
  "3": { previous: "$3,900.00", recent: "$3,720.00", change: "−$180.00",
    rows: [["travel", "−$326.67", "181.5%", 100, false], ["food", "+$173.00", "−96.1%", 53, true], ["transport", "−$26.33", "14.6%", 8.1, false]] },
  "6": { previous: "$3,540.00", recent: "$3,810.00", change: "+$270.00",
    rows: [["travel", "+$135.00", "50.0%", 100, true], ["transport", "+$130.50", "48.3%", 96.7, true], ["food", "+$4.50", "1.7%", 3.3, true]] },
} as const;
const priorPair = { previous: "$3,300.00", recent: "$3,600.00", change: "+$300.00",
  rows: [["transport", "+$219.00", "73.0%", 100, true], ["food", "+$41.00", "13.7%", 18.7, true], ["travel", "+$40.00", "13.3%", 18.3, true]] } as const;

function rangePositions([median, observed, middle]: readonly [string, string, string]) {
  const chartNumber = (value: string) => Number(value.replace(/[^\d.]/g, ""));
  const [min, max] = observed.split(" – ").map(chartNumber);
  const [left, right] = middle.split(" – ").map(chartNumber);
  const x = (amount: number) => min === max ? 50 : (amount - min) / (max - min) * 100;
  return { middleStart: x(left), middleEnd: x(right), median: x(chartNumber(median)) };
}

export function Insights() {
  const { scene, goHistory } = usePreview();
  const classification = useClassification();
  const { palette } = useAppearance();
  const scroll = useWorkspaceScroll("Insights");
  const [section, setSection] = useState<typeof sections[number]>("Cash flow");
  const [period, setPeriod] = useState<Period>("6");
  const [category, setCategory] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [drivers, setDrivers] = useState<"1" | "3" | "6">("3");
  const [pair, setPair] = useState("2026-11");
  const [yearComparison, setYearComparison] = useState(false);
  const picker = usePicker();
  const limited = scene === "Limited history";
  const covered = completedMonths.slice(-Math.min(Number(period), limited ? 2 : 12));
  const indices = [...covered, currentMonth].map((id) => months.indexOf(id));
  const details = statistics[period];
  const chartData = indices.map((idx) => {
    const [income, expenses, result] = cashFlow[idx];
    return { label: formatPeriod(months[idx]), values: [Number(income), Number(expenses)],
      detail: `Income ${usd(income)} · Expenses ${usd(expenses)} · Result ${usd(result)}`, incomplete: months[idx] === currentMonth };
  });
  const trendData = indices.map((idx) => ({ label: formatPeriod(months[idx]), values: [Number(trend[idx])],
    detail: `Category spending ${usd(trend[idx])} · Total expenses ${usd(cashFlow[idx][1])} · Net ${usd(cashFlow[idx][2])}`,
    incomplete: months[idx] === currentMonth }));
  const periodControl = <>
    <Copy variant="small" tone="mutedForeground">Completed months</Copy>
    <Segments options={periods} value={period} choose={setPeriod} label="Completed months" />
    <Copy variant="small" tone="mutedForeground">{formatPeriod(covered[0])} to {formatPeriod(covered[covered.length - 1])} · {covered.length} tracked months</Copy>
  </>;
  const driver = drivers === "1" && pair === "2026-10" ? priorPair : driverFixtures[drivers];
  const pairEnd = pair === "2026-11" ? 11 : 10;
  const before = drivers === "1" ? [completedMonths[pairEnd - 1]] : completedMonths.slice(-2 * Number(drivers), -Number(drivers));
  const after = drivers === "1" ? [completedMonths[pairEnd]] : completedMonths.slice(-Number(drivers));
  const range = (months: readonly string[]) => months.length === 1 ? formatPeriod(months[0])
    : `${formatPeriod(months[0])} to ${formatPeriod(months[months.length - 1])}`;
  return <Content {...scroll}>
    <Segments options={sections} value={section} choose={setSection} label="Insights section" />
    <ScreenState />
    {hasPreviewData(scene) && (scene === "Empty" ? <Card><Feedback text="No tracked financial history in this scenario." /></Card> : <>
      {section !== "Changes" && <Card>{periodControl}</Card>}
      {section === "Cash flow" && <Card title="Monthly result">
        {limited ? <Feedback text="Typical result is unavailable in this limited-history scenario." /> : <>
          <Metric hero label="Typical monthly result" value={details.typical} />
          <Copy>Typical break-even gap · {details.typical.slice(1)}</Copy>
          <Copy variant="small" tone="mutedForeground">{details.count}</Copy>
        </>}
        <InspectChart key={period + scene} points={chartData} names={["Actual income", "Actual expenses"]}
          onDrill={(i) => goHistory(months[indices[i]])} />
      </Card>}
      {section === "Spending habits" && <>
        <Card title="Income and spending consistency">
          {limited ? <Feedback text="At least three completed tracked months are needed." /> : <>
            <Copy variant="small" tone="mutedForeground">Separate scales · range line, middle half band and median marker</Copy>
            {([["Income", details.income], ["Expenses", details.expenses]] as const).map(([label, stats]) => <Card key={label} inset title={label}>
              <Metric label="Median" value={stats[0]} />
              <RangeGraphic {...rangePositions(stats)} />
              <Copy>Observed range · {stats[1]}</Copy><Copy>Middle 50% · {stats[2]}</Copy>
              <Copy variant="small" tone="mutedForeground">Low variation across the middle half</Copy>
            </Card>)}
            <Copy>Negative months that coincided with changes</Copy>
            <Copy variant="small" tone="mutedForeground">{details.coincidence}</Copy>
          </>}
        </Card>
        <Card title="Spending composition">
          {limited ? <Feedback text="Composition values are unavailable in this limited-history scenario." /> : <>
            <Metric label="Total completed-period expenses" value={details.total} />
            {[...composition[period]].sort((a, b) => b[3] - a[3]).map(([id, amount, share, width], i) => <View key={id} style={{ gap: 5 }}>
              <MoneyRow title={classification.name(id)} subtitle={`${share} of expenses${id === "travel" ? " · Archived" : ""}${category === id ? " · Selected in Category Spending Trends" : ""}`}
                amount={amount} onPress={() => {
                  setCategory(id);
                  AccessibilityInfo.announceForAccessibility(`${classification.name(id)} selected in Category Spending Trends.`);
                }} /><Bar width={width} color={palette.charts[i]} />
            </View>)}
          </>}
        </Card>
        <Card title="Category Spending Trends">
          <Action label={category ? classification.name(category) : "Select an expense category"} onPress={() => picker.open({
            title: "Expense category", options: classification.options("Expense", true), selected: category, choose: setCategory,
          })} />
          {!category ? <Feedback text="Choose a category to inspect its actual spending." />
          : category !== "food" ? <Feedback text="Detailed monthly trend values are unavailable for this reference category. Try Food & groceries for the illustrated series." />
          : <>
            {limited ? <Feedback text="Fewer than three completed category months. Typical spending is unavailable." /> : <>
              <Metric label="Typical completed-month spending" value={details.trends} />
              <MoneyRow title="Current actual category spending" amount="$520.00" />
              <Copy>{period === "12" ? "$49.50 above typical" : "Equal to typical"}</Copy>
            </>}
            <InspectChart key={period + scene} points={trendData} names={["Actual category spending"]} vertical
              reference={limited ? undefined : period === "12" ? 470.5 : 520}
              onDrill={(i) => goHistory(months[indices[i]], { type: "Expense", category })} />
            <Action label={historyOpen ? "Collapse monthly history" : "Expand monthly history"} selected={historyOpen} onPress={() => setHistoryOpen((value) => !value)} />
            {historyOpen && [...trendData].reverse().map((point, i) => <MoneyRow key={point.label} title={point.label}
              subtitle={`${point.incomplete ? "Incomplete · " : ""}${point.detail}`}
              onPress={() => goHistory(months[indices[indices.length - 1 - i]], { type: "Expense", category })} />)}
          </>}
        </Card>
      </>}
      {section === "Changes" && <>
        <Card title="Drivers of change">
          <Copy variant="small" tone="mutedForeground">Comparison window · completed months</Copy>
          <Segments options={["1", "3", "6"] as const} value={drivers} choose={setDrivers} label="Comparison months" />
          {drivers === "1" && <Action label={formatPeriod(pair)} onPress={() => picker.open({ title: "Recent comparison month",
            options: [{ id: "2026-11", label: "November 2026" }, { id: "2026-10", label: "October 2026" }], selected: pair, choose: setPair,
          })} />}
          {limited && drivers !== "1" ? <Feedback text="There are too few tracked months for this comparison. Try a one-month comparison." /> : <>
            <MoneyRow title="Previous average expenses" subtitle={range(before)} amount={driver.previous} />
            <MoneyRow title="Recent average expenses" subtitle={range(after)} amount={driver.recent} />
            <Metric label="Average monthly spending change" value={driver.change} tone="foreground" />
            {driver.rows.map(([id, change, share, position, increase]) => <View key={id} style={{ gap: 4 }}>
              <MoneyRow title={classification.name(id)} subtitle={`${share} contribution to total change`} amount={change}
                onPress={() => goHistory(after[after.length - 1], { type: "Expense", category: id })} />
              <DivergingBar position={position} increase={increase} />
            </View>)}
          </>}
        </Card>
        <Card title="Unusual months">
          {periodControl}
          {limited || period === "3" ? <Feedback text="At least six eligible completed months are needed to identify unusual values." /> :
            <MoneyRow title="June 2026 · Travel and accommodation · Higher than typical"
              subtitle={`Historical median · ${period === "6" ? "$345.00" : "$355.00"}`} amount="$1,300.00"
              onPress={() => goHistory("2026-06", { type: "Expense", category: "travel" })} />}
        </Card>
        <Card title="Year-over-year patterns">
          <Copy variant="small" tone="mutedForeground">Latest 12 vs previous 12 completed months · independent of the selected period</Copy>
          <Action label={yearComparison ? "Use reference history" : "Show alternate 24-month scenario"} selected={yearComparison}
            onPress={() => setYearComparison((value) => !value)} />
          {yearComparison ? <>
            <Copy>Alternate 24-month scenario</Copy>
            <Copy variant="small" tone="mutedForeground">Dec 2024–Nov 2025 vs Dec 2025–Nov 2026</Copy>
            {([
              ["Income", "$36,700.00", "$40,600.00", "+$3,900.00 · 10.6%", 90, 100],
              ["Expenses", "$39,200.00", "$44,100.00", "+$4,900.00 · 12.5%", 89, 100],
              ["Result", "−$2,500.00", "−$3,500.00", "−$1,000.00 · percentage unavailable", 0, 0],
            ] as const).map(([label, previous, recent, change, prevBar, nextBar]) => <Card key={label} inset title={label}>
              <MoneyRow title="Previous year" amount={previous} />{prevBar > 0 && <Bar width={prevBar} color={palette.charts[2]} />}
              <MoneyRow title="Recent year" amount={recent} />{nextBar > 0 && <Bar width={nextBar} />}
              <Copy>Change · {change}</Copy>
            </Card>)}
            <MoneyRow title="Transport" subtitle="Partial history · percentage unavailable" amount="+$2,140.00" />
            <DivergingBar position={100} increase />
            <MoneyRow title="Travel and accommodation" subtitle="Archived" amount="−$620.00" />
            <DivergingBar position={29} increase={false} />
          </> : <Feedback text="This comparison requires 24 completed tracked months. The reference history has at most 12." />}
        </Card>
      </>}
    </>)}
    {picker.sheet}
  </Content>;
}
