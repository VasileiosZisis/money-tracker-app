import { useInfiniteQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl } from "react-native";
import { AccountApiError } from "@/auth/account-api";
import type { MonthlyPlan, Plan, PlanType } from "@/auth/planning-contract";
import { Action, Card, Columns, Content, Copy, Feedback, Metric, MoneyRow, MonthStepper, Segments, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { useFinance } from "./finance-context";
import { adjacentMonth, formatMoney, formatPeriod } from "./format";
import { PendingPlanNotice } from "./plan-save";
import { FinancialSessionMessage } from "./read-states";

const sections = ["Monthly", "Manage plans"] as const;
const types = ["All", "Bills", "Income"] as const;
const statuses = ["Active", "Inactive"] as const;
const groupTypes: PlanType[] = ["BILL", "INCOME"];
export const planLabel = { BILL: "Bill", INCOME: "Income" };
export const planStatuses = {
  upcoming: "Upcoming", "due-today": "Due today", overdue: "Overdue", passed: "Passed",
  paid: "Paid", received: "Received", skipped: "Skipped", unavailable: "Unavailable",
} as const;

export function openPlan(type: PlanType, id: string, month?: string) {
  router.push({ pathname: "/plan-detail", params: { type, id, ...(month ? { month } : {}) } });
}

export function distinctPlanRows<T extends { id: string; type?: PlanType }>(pages: { items: T[] }[] | undefined) {
  const seen = new Set<string>();
  return (pages ?? []).flatMap((page) => page.items.filter(({ id, type }) => {
    const key = type ? type + ":" + id : id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }));
}

function PlanRow({ item, currency }: { item: Plan | MonthlyPlan; currency: string }) {
  const monthly = "month" in item ? item : undefined;
  const actual = monthly?.occurrence?.transaction;
  const amount = formatMoney(actual?.amount ?? item.amount, currency);
  const scheduled = (item.type === "BILL" ? "Due day " : "Expected day ") + item.day;
  const amountContext = actual ? (actual.amount === item.amount ? "Actual amount"
    : "Actual amount · Current recurring " + formatMoney(item.amount, currency)) : monthly ? "Current recurring amount" : undefined;
  return <MoneyRow title={item.category.name} amount={amount}
    subtitle={[item.name, item.subcategory?.name, item.category.isArchived && "Archived category", scheduled, amountContext].filter(Boolean).join(" · ")}
    icon={item.type === "BILL" ? "expense" : "income"}
    status={monthly ? planStatuses[monthly.status] : undefined}
    statusTone={monthly?.status === "overdue" ? "destructive" : monthly?.status === "due-today" ? "warning"
      : monthly?.status === "paid" || monthly?.status === "received" ? "success" : "mutedForeground"}
    onPress={() => openPlan(item.type, item.id, monthly?.month)} />;
}

type PlanPage = { page: string; snapshot: string } | null;

function pageAfter(last: { nextPage: number | null; snapshotRevision: string }): PlanPage {
  return last.nextPage === null ? null : { page: String(last.nextPage), snapshot: last.snapshotRevision };
}

export default function PlannedWorkspace() {
  const { scope, account, palette, planningDrillRef } = useFinance();
  const scroll = useWorkspaceScroll("Planned");
  const picker = usePicker();
  const [section, setSection] = useState<typeof sections[number]>("Monthly");
  const [selectedMonth, setMonth] = useState<string>();
  const [monthlyType, setMonthlyType] = useState<typeof types[number]>("All");
  const [templateType, setTemplateType] = useState<typeof types[number]>("All");
  const [status, setStatus] = useState<typeof statuses[number]>("Active");
  const [showHandled, setShowHandled] = useState(true);
  const month = selectedMonth ?? account.currentMonth;
  const monthly = section === "Monthly";
  const typeFilter = monthly ? monthlyType : templateType;
  const type = typeFilter === "Bills" ? "BILL" : typeFilter === "Income" ? "INCOME" : undefined;

  useFocusEffect(useCallback(() => {
    if (!planningDrillRef.current) return;
    setMonth(planningDrillRef.current);
    planningDrillRef.current = null;
    setSection("Monthly");
    setMonthlyType("All");
    setShowHandled(true);
  }, [planningDrillRef]));

  const occurrences = useInfiniteQuery({
    queryKey: ["finance", "planned", "monthly", month, type, showHandled, account.localDate, account.currency],
    queryFn: ({ pageParam, signal }) => scope.plannedMonth({ month, type,
      showHandled: showHandled ? "true" : "false", ...pageParam }, signal),
    initialPageParam: null as PlanPage,
    getNextPageParam: pageAfter,
    enabled: scope.ready && monthly, staleTime: 30_000,
  });
  const templates = useInfiniteQuery({
    queryKey: ["finance", "planned", "templates", type, status, account.currency],
    queryFn: ({ pageParam, signal }) => scope.planTemplates({ type, active: status === "Active" ? "true" : "false",
      ...pageParam }, signal),
    initialPageParam: null as PlanPage,
    getNextPageParam: pageAfter,
    enabled: scope.ready && !monthly, staleTime: 30_000,
  });
  const query = monthly ? occurrences : templates;
  const stale = query.error instanceof AccountApiError && query.error.code === "STALE_RECORD";
  const current = occurrences.data?.pages[0];
  const rows: (TemplateOrMonthly)[] = monthly ? distinctPlanRows(occurrences.data?.pages) : distinctPlanRows(templates.data?.pages);
  const currency = query.data?.pages[0]?.currency ?? account.currency;
  const previous = adjacentMonth(month, -1);
  const next = adjacentMonth(month, 1);

  function chooseMonth() {
    const options = new Set([month, account.currentMonth]);
    for (let offset = -12; offset <= 12; offset++) options.add(adjacentMonth(month, offset));
    picker.open({ title: "Planned month", ordered: true, selected: month, choose: setMonth,
      options: [...options].sort().reverse().map((id) => ({ id, label: formatPeriod(id) })) });
  }

  return <Content {...scroll} refreshControl={<RefreshControl refreshing={query.isRefetching}
    tintColor={palette.primary} colors={[palette.primary]} onRefresh={() => void query.refetch()} />}>
    {!scope.ready ? <FinancialSessionMessage /> : <>
      <Segments options={sections} value={section} choose={setSection} label="Planned section" />
      <Action label="Add planned item" kind="primary" icon="add" onPress={() => router.push("/plan-editor")} />
      <PendingPlanNotice />
      {monthly && <>
        <MonthStepper label={formatPeriod(month)} open={chooseMonth}
          previous={previous !== month ? () => setMonth(previous) : undefined}
          next={next !== month ? () => setMonth(next) : undefined} />
        {current && <Card title="Pending this month" compact><Columns>
          <Metric label="Reserved bills" value={formatMoney(current.pendingBills, currency)} />
          <Metric label="Pending income" value={formatMoney(current.pendingIncome, currency)} />
        </Columns></Card>}
      </>}
      <Segments options={types} value={typeFilter} choose={monthly ? setMonthlyType : setTemplateType} label="Planned item type" />
      {monthly ? <Action kind="text" label={showHandled ? "Hide handled items" : "Show handled items"}
        selected={showHandled} onPress={() => setShowHandled(!showHandled)} />
        : <Segments options={statuses} value={status} choose={setStatus} label="Plan status" />}
      {query.isPending && <Feedback text="Loading planned items…" busy />}
      {query.isError && <Feedback text={stale ? "Plans changed. Refresh to see the current list and totals." : query.data ? "Couldn’t refresh planned items." : "Couldn’t load planned items."}
        retry={() => void query.refetch()} />}
      {query.data && !rows.length && !(monthly && !showHandled) &&
        <Card><Feedback text={monthly ? "No planned items for this month and filter." : "No plans match these filters."} /></Card>}
      {query.data && !rows.length && monthly && !showHandled &&
        <Card><Feedback text="No pending items for this month and filter. Show handled items to review monthly history." /></Card>}
      {groupTypes.map((kind) => {
        const items = rows.filter((item) => item.type === kind);
        if (!items.length) return null;
        const pending = items.filter((item) => !("occurrence" in item) || !item.occurrence);
        const handled = items.filter((item) => "occurrence" in item && item.occurrence);
        return <Card key={kind} title={kind === "BILL" ? "Bills" : "Income"}>
          {monthly && <Copy variant="label" accessibilityRole="header">Pending</Copy>}
          {monthly && !pending.length && !query.hasNextPage && <Copy tone="mutedForeground">All items handled.</Copy>}
          {pending.map((item) => <PlanRow key={item.id} item={item} currency={currency} />)}
          {monthly && showHandled && handled.length > 0 && <>
            <Copy variant="label" accessibilityRole="header">Handled</Copy>
            {handled.map((item) => <PlanRow key={item.id} item={item} currency={currency} />)}
          </>}
        </Card>;
      })}
      {query.hasNextPage && !stale && <Action label={query.isFetchingNextPage ? "Loading…" : "Load more"}
        disabled={query.isFetching} onPress={() => void query.fetchNextPage()} />}
      {picker.sheet}
    </>}
  </Content>;
}

type TemplateOrMonthly = Plan | MonthlyPlan;
