import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { BackHandler, Keyboard } from "react-native";
import { AccountApiError } from "@/auth/account-api";
import type { MonthlyPlan, PlanCandidate, PlanMutation, PlanType, Template } from "@/auth/planning-contract";
import { Action, Card, Copy, DetailFrame, Feedback, Field, Metric, MoneyRow, StatusLine } from "@/components/native-ui";
import { TransactionDatePicker } from "@/components/transaction-date-picker";
import { normalizedAdjustmentAmount } from "./adjustment-draft";
import { useFinance } from "./finance-context";
import { formatLocalDate, formatMoney, formatPeriod } from "./format";
import { closePlanScreen, confirmPlan, PendingPlanNotice, usePlanSave } from "./plan-save";
import { distinctPlanRows, planLabel, planStatuses } from "./planned-workspace";
import { FinancialSessionMessage } from "./read-states";

export function useTemplate(type?: PlanType, id?: string) {
  const { scope, account } = useFinance();
  return useQuery({
    queryKey: ["finance", "planned", "template", type, id, account.currency],
    queryFn: async ({ signal }) => {
      const data = await scope.planTemplates({ type, id }, signal);
      const item = data.items[0];
      if (!item || item.id !== id || item.type !== type) throw new AccountApiError("INVALID_RESPONSE");
      return { item, currency: data.currency };
    },
    enabled: scope.ready && !!id && !!type, staleTime: 30_000,
  });
}

function useMonthlyPlan(type?: PlanType, id?: string, month?: string) {
  const { scope, account } = useFinance();
  return useQuery({
    queryKey: ["finance", "planned", "item", type, id, month, account.localDate, account.currency],
    queryFn: ({ signal }) => scope.plannedItem({ type: type!, id: id!, month: month! }, signal),
    enabled: scope.ready && !!type && !!id && !!month, staleTime: 30_000,
  });
}

export default function PlanDetailScreen() {
  const params = useLocalSearchParams<{ type?: string; id?: string; month?: string }>();
  const { scope } = useFinance();
  const type = params.type === "BILL" || params.type === "INCOME" ? params.type : undefined;
  const month = typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : undefined;
  const id = typeof params.id === "string" ? params.id : undefined;
  const template = useTemplate(month ? undefined : type, id);
  const monthly = useMonthlyPlan(type, id, month);
  const query = month ? monthly : template;
  const [stage, setStage] = useState<{ kind: "generate" | "link"; item: MonthlyPlan }>();

  const save = usePlanSave(closePlanScreen, { active: !stage, detail: type && id ? { type, id, month } : undefined });

  if (scope.ready && type && id && (!params.month || month) && query.data) {
    if (stage) return <HandlePlan kind={stage.kind} item={stage.item} currency={query.data.currency}
      back={() => setStage(undefined)} refresh={async () => { const result = await query.refetch(); if (!result.isError) setStage(undefined); }} />;
    if (month && monthly.data) return <MonthlyDetails item={monthly.data.item} currency={monthly.data.currency}
      save={save} fetching={query.isFetching} refresh={query.refetch} failed={query.isError}
      start={(kind) => setStage({ kind, item: monthly.data.item })} />;
    if (!month && template.data) return <TemplateDetails item={template.data.item} currency={template.data.currency}
      save={save} fetching={query.isFetching} failed={query.isError} refresh={query.refetch} />;
  }

  return <DetailFrame title="Planned item" close={save.requestClose} closeDisabled={save.busy}>
    <PendingPlanNotice verify={save.verify} open={save.open} />
    {save.feedback}
    {!scope.ready ? <FinancialSessionMessage /> : !type || !id || (params.month && !month)
      ? <Feedback text="This planned item is unavailable." />
      : query.isPending ? <Feedback text="Loading planned item…" busy />
      : <Feedback text="This planned item couldn’t be loaded." retry={() => void query.refetch()} />}
  </DetailFrame>;
}

type ReadProps = { save: ReturnType<typeof usePlanSave>; currency: string; fetching: boolean; failed: boolean; refresh: () => Promise<unknown> };

function PlanDetailsCard({ item, currency }: { item: MonthlyPlan | Template; currency: string }) {
  const month = "month" in item ? item : undefined;
  const actual = month?.occurrence?.transaction;
  return <Card title={item.category.name}>
    <Copy variant="label">{item.name}</Copy>
    {item.subcategory && <Copy>{item.subcategory.name}</Copy>}
    {item.category.isArchived && <StatusLine text="Archived category" />}
    {month ? <>
      <Copy>{formatPeriod(month.month)}</Copy>
      <Copy>Scheduled {formatLocalDate(month.scheduledDate)}</Copy>
      <StatusLine text={planStatuses[month.status]} />
      {!item.isActive && <StatusLine text="Inactive recurring plan" />}
      {actual && <Metric label="Actual amount" value={formatMoney(actual.amount, currency)} />}
    </> : <>
      <Copy>{item.type === "BILL" ? "Due" : "Expected"} on day {item.day} each month</Copy>
      <StatusLine text={item.isActive ? "Active" : "Inactive"} />
    </>}
    <Metric label="Current recurring amount" value={formatMoney(item.amount, currency)} />
    {item.source && <Copy>Source · {item.source}</Copy>}
    {item.note && <Copy selectable>{item.note}</Copy>}
  </Card>;
}

function TemplateDetails({ item, currency, fetching, failed, refresh, save }: ReadProps & { item: Template }) {
  const target = { type: item.type, id: item.id, revision: item.lifecycleRevision };
  const remove: PlanMutation = { ...target, operation: "plan.delete" };
  const lifecycle: PlanMutation = { ...target, operation: "plan.lifecycle", active: !item.isActive };
  const label = item.isActive ? "Deactivate" : "Activate";
  const history = item.occurrenceCount === 1 ? "1 monthly occurrence" : item.occurrenceCount + " monthly occurrences";
  const refreshDetails = () => { void refresh().then(save.reset); };

  return <DetailFrame title={planLabel[item.type] + " plan"} close={save.requestClose} closeDisabled={save.busy}>
    <PendingPlanNotice verify={save.verify} open={save.open} />
    {save.feedback}
    {(failed || save.stale) && <Feedback text="Refresh before confirming changes." retry={refreshDetails} />}
    <PlanDetailsCard item={item} currency={currency} />
    <Action label="Edit plan" kind="primary" disabled={fetching || failed || save.disabled()} onPress={() =>
      save.open(() => router.push({ pathname: "/plan-editor", params: { type: item.type, id: item.id } }))} />
    <Action label={label} disabled={fetching || failed || save.disabled(lifecycle)} onPress={() => confirmPlan(label + " plan?",
      item.isActive ? "This removes the plan from active monthly planning and its forecast totals. Existing monthly handling and actual transactions are kept."
        : "This returns the plan to active monthly planning and its forecast totals. Existing monthly handling and actual transactions are kept.",
      label, () => void save.send(lifecycle, item.isActive ? "Plan deactivated." : "Plan activated."))} />
    <Action label="Delete plan" kind="danger" disabled={fetching || failed || save.disabled(remove)} onPress={() => confirmPlan("Delete plan?",
      "This deletes the recurring plan and " + history + ". Generated and linked actual transactions are kept.",
      "Delete plan", () => void save.send(remove, "Plan deleted."), true)} />
  </DetailFrame>;
}

function MonthlyDetails({ item, currency, fetching, failed, refresh, start, save }: ReadProps & {
  item: MonthlyPlan; start: (kind: "generate" | "link") => void;
}) {
  const actual = item.occurrence?.transaction;
  const mark = item.type === "BILL" ? "Mark as paid" : "Mark as received";
  const target = { type: item.type, id: item.id, month: item.month, revision: item.monthRevision };
  const undo: PlanMutation = { ...target, operation: "plan.undo" };
  const skip: PlanMutation = { ...target, operation: "plan.skip" };
  const undoChangesActuals = !!actual && item.status !== "skipped" && item.occurrence?.origin !== "LINKED";
  const outcome = item.status === "skipped" ? "This removes the skipped state. Actual transactions stay unchanged."
    : item.occurrence?.origin === "LINKED" ? "This removes monthly handling and keeps the existing transaction."
      : "This deletes the generated transaction and removes handling for this month.";
  const blocked = fetching || failed;
  return <DetailFrame title="Monthly planned item" close={save.requestClose} closeDisabled={save.busy}>
    <PendingPlanNotice verify={save.verify} open={save.open} />
    {save.feedback}
    {(failed || save.stale) && <Feedback text="Refresh before confirming changes." retry={() => { void refresh().then(save.reset); }} />}
    <PlanDetailsCard item={item} currency={currency} />
    {item.occurrence && item.status !== "unavailable" && <Card title="Monthly handling">
      <Copy>{item.status === "skipped" ? "Skipped" : item.occurrence.origin === "LINKED" ? "Linked transaction" : "Generated transaction"}</Copy>
      {actual && <>
        <Copy>{[formatLocalDate(actual.localDate), actual.category, actual.subcategory, actual.source].filter(Boolean).join(" · ")}</Copy>
        {actual.note && <Copy selectable>{actual.note}</Copy>}
        <Action label="View associated transaction" disabled={save.busy}
          onPress={() => save.open(() => router.push({ pathname: "/transaction-detail", params: { id: actual.id } }))} />
      </>}
      <Action label="Undo monthly handling" kind="danger" disabled={blocked || !item.canUndo || save.disabled(undo)}
        onPress={() => confirmPlan("Undo monthly handling?", item.name + " · " + formatPeriod(item.month) + "\n\n" + outcome,
          "Undo handling", () => void save.send(undo, "Monthly handling undone.", undoChangesActuals), undoChangesActuals)} />
    </Card>}
    {!item.occurrence && item.canHandle && <>
      <Action label={mark} kind="primary" disabled={blocked || save.disabled()} onPress={() => { if (!save.isBusy()) start("generate"); }} />
      <Action label="Link existing transaction" disabled={blocked || save.disabled()} onPress={() => { if (!save.isBusy()) start("link"); }} />
      <Action label="Skip this month" kind="text" disabled={blocked || save.disabled(skip)} onPress={() => confirmPlan("Skip this month?",
        item.name + " · " + formatPeriod(item.month) + "\n\n" +
        (item.status === "passed" ? "This records a skip in a completed month. Actuals and totals stay the same."
          : "This removes the item from " + (item.type === "BILL" ? "reserved bills" : "pending income") + " for the selected month. No transaction is created.") +
        " The recurring plan is kept.",
        "Skip this month", () => void save.send(skip, "Plan skipped for this month."))} />
    </>}
  </DetailFrame>;
}

type HandlingProps = { item: MonthlyPlan; currency: string; back: () => void; refresh: () => Promise<void> };

export function planAmountError(value: string) {
  return !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value) || normalizedAdjustmentAmount(value) === "0.00"
    ? "Enter a positive amount with up to 12 integer digits and 2 decimals." : undefined;
}

function HandlePlan({ item, kind, currency, back, refresh }: HandlingProps & { kind: "generate" | "link" }) {
  const { scope, account } = useFinance();
  const [amount, setAmount] = useState(item.amount);
  const [date, setDate] = useState(item.defaultActualDate);
  const [note, setNote] = useState("");
  const [dateOpen, setDateOpen] = useState(false);
  const [selected, setSelected] = useState<PlanCandidate>();
  const [amountError, setAmountError] = useState<string>();
  const link = kind === "link";
  const target = { type: item.type, id: item.id, month: item.month, revision: item.monthRevision };
  const dirty = Boolean(selected || amount !== item.amount || note || date !== item.defaultActualDate);
  const save = usePlanSave(closePlanScreen, { dirty, onBack: back });
  const candidates = useInfiniteQuery({
    queryKey: ["finance", "planned", "candidates", target],
    queryFn: ({ signal, pageParam }) => scope.planCandidates({ ...target, cursor: pageParam ?? undefined }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: scope.ready && link, staleTime: 30_000,
  });
  const rows = distinctPlanRows(candidates.data?.pages);
  const candidateStale = candidates.error instanceof AccountApiError && candidates.error.code === "STALE_RECORD";
  const availableSelection = selected && rows.some((row) => row.id === selected.id && row.revision === selected.revision);
  const linkCommand: PlanMutation | undefined = selected && availableSelection ? { ...target, operation: "plan.link",
    transactionId: selected.id, candidateRevision: selected.revision } : undefined;
  const command: PlanMutation | undefined = link ? linkCommand : { ...target, operation: "plan.generate", amount: normalizedAdjustmentAmount(amount.trim()), localDate: date, note: note.trim() || null };
  const success = link ? "Transaction linked." : item.type === "BILL" ? "Bill marked paid." : "Income marked received.";

  function submit() {
    if (!command) return;
    if (!link) {
      const error = planAmountError(amount.trim());
      setAmountError(error);
      if (error) return;
    }
    void save.send(command, success);
  }

  const { isBusy, open } = save;
  const close = useCallback(() => {
    if (isBusy()) return;
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    if (dirty) confirmPlan("Discard changes?", "The current draft will be cleared. An interrupted submission can still be verified.", "Discard", () => open(back), true);
    else open(back);
  }, [isBusy, open, dirty, back]);

  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { close(); return true; });
    return () => listener.remove();
  }, [close]));

  const matchesPending = !!command && scope.canRetryMutation(command);
  const reset = () => {
    if (save.isBusy()) return;
    if (dirty) confirmPlan("Discard this confirmation?", "Review the latest plan before starting a new confirmation. This clears the current selection and draft.",
      "Discard and refresh", () => { if (!save.isBusy()) void refresh(); }, true);
    else void refresh();
  };
  return <DetailFrame title={link ? "Link transaction" : item.type === "BILL" ? "Mark as paid" : "Mark as received"}
    close={close} closeDisabled={save.busy} keyboardForm={!link}
    footer={<Action label={scope.savingWrite ? "Saving…" : matchesPending ? "Retry same submission"
      : link ? "Confirm link" : "Confirm actual transaction"} kind="primary"
      disabled={!scope.ready || !command || save.disabled(command) || candidateStale || (link && (candidates.isFetching || candidates.isError))}
      onPress={submit} />}>
    <PendingPlanNotice verify={save.verify} open={save.open} />
    {save.feedback}
    {(save.stale || candidateStale) && <Feedback text="The plan or its eligible transactions changed. Go back to review the current details." retry={reset} />}
    <Card title={item.name}>
      <Copy>{formatPeriod(item.month)}</Copy>
      <Copy>{link ? "Select an eligible transaction. Linking keeps the existing actual amount and creates no transaction."
        : "Confirm the actual amount and date. This creates one transaction and keeps the recurring plan."}</Copy>
    </Card>
    {link ? <Card title="Eligible transactions">
      {candidates.isPending && <Feedback text="Loading candidates…" busy />}
      {candidates.isError && !candidateStale && <Feedback text="Couldn’t load eligible transactions." retry={() => void candidates.refetch()} />}
      {candidates.data && !rows.length && <Feedback text="No eligible transactions. Go back to mark the item or skip this month." />}
      {rows.map((row) => <MoneyRow key={row.id} title={row.category}
        subtitle={[row.subcategory, row.source, formatLocalDate(row.localDate), row.sameCategory && "Same category",
          row.sameSubcategory && "Same subcategory", row.sameAmount && "Exact amount"].filter(Boolean).join(" · ")}
        amount={formatMoney(row.amount, currency)} selected={selected?.id === row.id}
        onPress={() => { if (!scope.savingWrite && !save.pending) setSelected(row); }} />)}
      {candidates.hasNextPage && <Action label="Load more" disabled={candidates.isFetching} onPress={() => void candidates.fetchNextPage()} />}
    </Card> : <>
      <Card><Field label="Actual amount" amount currency={currency} keyboardType="decimal-pad" maxLength={15}
        value={amount} editable={!scope.savingWrite && !save.pending} errorPosition="before" error={amountError ?? save.errorFields?.amount}
        onChangeText={(text) => { setAmount(text.replace(",", ".")); save.clear("amount"); if (amountError) setAmountError(planAmountError(text.trim())); }} /></Card>
      <Card title="Transaction details">
        <Action label={formatLocalDate(date)} fieldLabel="Actual date" kind="selector" disabled={scope.savingWrite || save.pending}
          onPress={() => { Keyboard.dismiss(); setDateOpen(true); }} />
        {save.errorFields?.localDate && <StatusLine text={save.errorFields.localDate} tone="destructive" />}
        <Copy>{[item.category.name, item.subcategory?.name, item.source].filter(Boolean).join(" · ")}</Copy>
        {item.note && <Copy>Recurring note · {item.note}</Copy>}
        <Field label="Note override (optional)" multiline value={note} maxLength={500}
          error={save.errorFields?.note} errorPosition="before" editable={!scope.savingWrite && !save.pending}
          onChangeText={(value) => { setNote(value); save.clear("note"); }} />
      </Card>
      {dateOpen && <TransactionDatePicker date={date} allowedMonths={[item.month]} today={account.localDate}
        restrictToAllowedMonths close={() => setDateOpen(false)}
        choose={(value) => { setDate(value); save.clear("localDate"); setDateOpen(false); }} />}
    </>}
  </DetailFrame>;
}
