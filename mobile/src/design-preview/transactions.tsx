import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Alert, Keyboard, RefreshControl, TextInput, View } from "react-native";

import { Action, Card, Content, Copy, Feedback, MoneyRow, Segments, SelectorPair, usePicker } from "@/components/native-ui";
import { TransactionFields } from "@/components/transaction-fields";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { formatLocalDate, formatMoney } from "@/finance/format";
import { usePreview } from "./context";
import { currentMonth, type Kind, type RecordItem } from "./fixtures";
import { changeFilters, cleanFilters, completeFixtureTransaction, historyRows, holdFixtureTransaction, positiveAmount, previewLocalDate, removeTransaction, type Filters } from "./preview-model";
import { confirm, DateControl, hasPreviewData, MonthControl, PreviewDetail, ScreenState, useClassification } from "./preview-ui";

const types = ["All", "Income", "Expense"] as const;
const entryTypes = ["Expense", "Income"] as const;
const outcomes = ["Success", "Rejection", "Unknown outcome"] as const;
const all = (label: string) => ({ id: "", label });
export const signed = (row: RecordItem) => row.type === "Expense" ? formatMoney("-" + row.amount, "USD") : "+" + formatMoney(row.amount, "USD");
const largeAmounts = [
  { title: "Long classification name for a substantial recorded expense", subtitle: "Detailed subcategory / An extended merchant name", amount: "−US$999,999,999,999.99", icon: "expense" },
  { title: "Long classification name for a substantial recorded income", subtitle: "Detailed subcategory / An extended source name", amount: "+US$999,999,999,999.99", icon: "income" },
  { title: "Ordinary expense", amount: formatMoney("-42.50", "USD", "en-US"), icon: "expense" },
  { title: "Canadian French currency format", amount: formatMoney("-999999999999.99", "USD", "fr-CA"), icon: "expense" },
  { title: "Arabic currency format", amount: formatMoney("999999999999.99", "EGP", "ar-EG"), icon: "income" },
] as const;

export function Transactions() {
  const { data, setData, scene, open, historyTarget, observeHistory } = usePreview();
  const classification = useClassification();
  const scroll = useWorkspaceScroll("Transactions");
  const picker = usePicker();
  const [month, setMonth] = useState(historyTarget?.month ?? currentMonth);
  const [filters, setFilters] = useState<Filters>({ ...cleanFilters, ...historyTarget?.filters });
  const [limit, setLimit] = useState(4);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState("");
  const refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(refreshTimer.current), []);
  useEffect(() => { observeHistory(month, filters); }, [filters, month, observeHistory]);
  const rows = scene === "Empty" ? [] : historyRows(data.records, month, filters);
  const pending = data.pending;
  const filtered = filters.type !== "All" || !!filters.category || !!filters.subcategory;
  const reviewingPending = pending?.date.startsWith(month) && filters.type === "All" && !filters.category && !filters.subcategory;
  const kind = filters.type === "All" ? undefined : filters.type;
  const categoryChoices = [all("All categories"), ...classification.options(kind, true)];
  const subcategoryChoices = [all("All subcategories"), ...classification.subOptions(filters.category, kind, true)];
  function filter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((state) => changeFilters(state, key, value));
    setLimit(4);
  }
  function refresh() {
    setRefreshing(true);
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      setLimit(4);
      setRefreshing(false);
      setNotice("Fictional list refreshed.");
    }, 350);
  }
  return <Content {...scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
    <MonthControl month={month} choose={(value) => { setMonth(value); setLimit(4); }} />
    {pending && <Card title="Interrupted fictional save">
      <MoneyRow title={classification.name(pending.category)} subtitle={`${pending.type} · ${formatLocalDate(pending.date)}`} amount={signed(pending)} />
      {reviewingPending ? <Action label="Confirm reviewed" onPress={() => confirm("Resolve simulated save?",
        "The fictional service did not apply this attempt. Resolving it lets you continue recording transactions.", "Confirm reviewed",
        () => setData((state) => ({ ...state, pending: undefined })))} />
        : <Action label="Open month for review" onPress={() => { setMonth(pending.date.slice(0, 7)); setFilters(cleanFilters); setLimit(4); }} />}
    </Card>}
    <Card>
      <Segments options={types} value={filters.type} choose={(value) => filter("type", value)} label="Transaction type" />
      <SelectorPair labelAlign="center" first={{ label: categoryChoices.find(({ id }) => id === filters.category)?.label ?? "Choose category",
        onPress: () => picker.open({
          title: "Filter by category", options: categoryChoices, selected: filters.category, choose: (id) => filter("category", id),
        }) }} second={{ label: subcategoryChoices.find(({ id }) => id === filters.subcategory)?.label ?? "Choose subcategory",
        onPress: () => picker.open({
          title: "Filter by subcategory", options: subcategoryChoices, selected: filters.subcategory, choose: (id) => filter("subcategory", id),
        }) }} />
      {filtered && <Action kind="text" label="Reset filters" onPress={() => { setFilters(cleanFilters); setLimit(4); }} />}
    </Card>
    <ScreenState />
    {scene === "Long amounts" && <Card title="Fictional amount layout">
      {largeAmounts.map((row) => <MoneyRow key={row.title} {...row} tone={row.icon === "expense" ? "destructive" : "success"}
        onPress={() => Alert.alert("Fictional row selected", row.title)} />)}
    </Card>}
    {month !== currentMonth && hasPreviewData(scene) && scene !== "Empty" && <Feedback text="Historical drill-down uses sample rows. Complete transaction records are unavailable for this reference month." />}
    {notice && <Copy variant="small" accessibilityLiveRegion="polite">{notice}</Copy>}
    {hasPreviewData(scene) && (!rows.length ? <Card><Feedback text={filtered ? "No fictional transactions match these filters." : "No fictional transactions in this month."} /></Card> :
      [...new Set(rows.slice(0, limit).map((row) => row.date))].map((date) => <View key={date} style={{ gap: 5 }}>
        <Copy variant="label" accessibilityRole="header">{formatLocalDate(date)}</Copy>
        <Card>
        {rows.slice(0, limit).filter((row) => row.date === date).map((row) => <MoneyRow key={row.id}
          title={classification.name(row.category)} subtitle={[classification.sub(row.subcategory), row.source, row.note && "Has note"].filter(Boolean).join(" · ")}
          amount={signed(row)} tone={row.type === "Expense" ? "destructive" : "success"} icon={row.type === "Expense" ? "expense" : "income"}
          onPress={() => open({ kind: "transaction", id: row.id })} />)}
        </Card>
      </View>))}
    {hasPreviewData(scene) && rows.length > limit && <Action label="Load more" onPress={() => setLimit((count) => count + 4)} />}
    <Action label="Manage categories" onPress={() => open({ kind: "categories" })} />
    {picker.sheet}
  </Content>;
}

export function TransactionDetail({ id, active }: { id?: string; active: boolean }) {
  const { data, setData, open, close } = usePreview();
  const classification = useClassification();
  const row = data.records.find((row) => row.id === id);
  const link = Object.entries(data.occurrences).find(([, value]) => value.recordId === id);
  return <PreviewDetail title="Transaction detail" active={active}>
    {!row ? <Feedback text="This fictional transaction is no longer available." /> : <>
      <Card title={classification.name(row.category)}>
        <MoneyRow title={row.type} amount={signed(row)} />
        <MoneyRow title="Date" subtitle={formatLocalDate(row.date)} />
        <MoneyRow title="Subcategory" subtitle={classification.sub(row.subcategory) ?? "None"} />
        <MoneyRow title="Source" subtitle={row.source || "None"} />
        <MoneyRow title="Note" subtitle={row.note || "None"} />
        {link && <MoneyRow title="Planned occurrence" subtitle={link[1].origin} />}
      </Card>
      <Action label="Edit transaction" disabled={!!data.pending && data.pending.id !== id} onPress={() => open({ kind: "transaction-edit", id })} />
      <Action label="Delete transaction" kind="danger" disabled={data.pending?.id === row.id} onPress={() => confirm("Delete fictional transaction?",
        link ? "The transaction is removed and the related planned item becomes unhandled." : "This removes the record from the fictional history.",
        "Delete transaction", () => { setData((state) => removeTransaction(state, row.id)); close(); }, true)} />
    </>}
  </PreviewDetail>;
}

export function TransactionEditor({ id, active }: { id?: string; active: boolean }) {
  const { data, setData, nextId, close, goHistory, open, notify, transactionNotice } = usePreview();
  const classification = useClassification();
  const picker = usePicker();
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);
  const today = previewLocalDate(data.zone);
  const [initial] = useState<RecordItem>(() => (!id || data.pending?.id === id ? data.pending : undefined)
    ?? data.records.find((row) => row.id === id) ?? { id: "", type: "Expense", category: "", amount: "", date: today, source: "", note: "" });
  const [draft, setDraft] = useState(initial);
  const [showDate, setShowDate] = useState(false);
  const [errors, setErrors] = useState<Parameters<typeof TransactionFields>[0]["errors"]>({});
  const [outcome, setOutcome] = useState<typeof outcomes[number]>("Success");
  const [phase, setPhase] = useState<"editing" | "saving" | "unknown">(() => data.pending ? "unknown" : "editing");
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const category = data.classifications.find((item) => item.id === draft.category && item.type === draft.type);
  const subcategoryValid = !draft.subcategory || category?.children.some((child) => child.id === draft.subcategory);
  const pending = phase === "unknown";
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  function patch(change: Partial<RecordItem>) {
    setDraft((current) => ({ ...current, ...change }));
    setErrors({});
    setNotice("");
  }
  function submit(retry = false) {
    if (running.current) return;
    const amount = positiveAmount(draft.amount);
    const nextErrors = { ...(amount ? {} : { amount: "Enter a positive amount with up to two decimals." }),
      ...(category ? {} : { category: "Choose a category." }),
      ...(subcategoryValid ? {} : { subcategory: "This subcategory is unavailable. Choose another or select None." }) };
    if (!amount || !category || !subcategoryValid) {
      setErrors(nextErrors);
      if (!amount) amountRef.current?.focus();
      return;
    }
    Keyboard.dismiss();
    setNotice("");
    running.current = true;
    setPhase("saving");
    timer.current = setTimeout(() => {
      running.current = false;
      if (!retry && outcome === "Rejection") {
        setPhase("editing");
        setNotice("The simulator rejected this save. Adjust the fields or choose Success and try again.");
        return;
      }
      if (!retry && outcome === "Unknown outcome") {
        setData((state) => holdFixtureTransaction(state, { ...draft, amount }));
        setPhase("unknown");
        return;
      }
      const recordId = draft.id || nextId();
      setData((state) => completeFixtureTransaction(state, { ...draft, amount }, recordId, retry));
      const message = transactionNotice({ ...draft, amount });
      AccessibilityInfo.announceForAccessibility(message);
      notify(message);
      close();
    }, 550);
  }
  return <PreviewDetail title={draft.id ? "Edit Transaction" : "Add Transaction"} active={active} edit dirty={dirty && !pending}
    busy={phase === "saving"} saving={phase === "saving"}
    onSave={pending ? undefined : { label: draft.id ? "Save changes" : draft.type === "Income" ? "Save income" : "Save expense", run: () => submit() }}>
    <Segments options={entryTypes} value={draft.type} label="Transaction type"
      choose={(type: Kind) => { if (!pending && phase !== "saving" && type !== draft.type) patch({ type, category: "", subcategory: undefined }); }} />
    {notice && <Feedback text={notice} />}
    {phase === "saving" && <Feedback text="Confirming the simulated save…" busy />}
    {pending && <Card title="Save outcome unknown">
      <MoneyRow title={category?.name ?? "Category unavailable"} subtitle={`${draft.type} · ${formatLocalDate(draft.date)}`}
        amount={signed({ ...draft, amount: draft.amount.replace(",", ".") })} />
      <Copy>Retry the same draft or review fictional history before making a replacement.</Copy>
      <Action label="Retry same save" onPress={() => submit(true)} kind="primary" />
      <Action label="Review interrupted save" onPress={() => goHistory(draft.date.slice(0, 7))} />
    </Card>}
    <TransactionFields currency="USD" autoFocus={!id} amountRef={amountRef} disabled={pending || phase === "saving"} errors={errors}
      amount={draft.amount} date={`${draft.date === today ? "Today · " : ""}${formatLocalDate(draft.date)}`}
      source={draft.source ?? ""} note={draft.note ?? ""} update={(key, value) => patch({ [key]: value })}
      category={category?.name ?? "Choose category"} subcategory={classification.sub(draft.subcategory) ?? "None"}
      canChooseSubcategory={!!category?.children.length || !!draft.subcategory}
      chooseCategory={() => picker.open({ title: `${draft.type} category`,
        options: [...classification.options(draft.type), ...(category?.archived ? [{ id: category.id, label: category.name, detail: "Existing archived assignment" }] : [])],
        selected: draft.category, choose: (value) => patch({ category: value, subcategory: value === draft.category ? draft.subcategory : undefined }) })}
      chooseSubcategory={() => picker.open({ title: "Subcategory", options: [all("None"), ...classification.subOptions(draft.category, draft.type, !!category?.archived)],
        selected: draft.subcategory, choose: (value) => patch({ subcategory: value || undefined }) })}
      chooseDate={() => { Keyboard.dismiss(); setShowDate(true); }} />
    {!classification.options(draft.type).length && !pending && <Card><Feedback text="There are no active categories for this type." />
      <Action label="Manage categories" onPress={() => open({ kind: "categories" })} />
    </Card>}
    {!pending && phase !== "saving" && <Card title="Simulated save response">
      <Segments options={outcomes} value={outcome} choose={setOutcome} label="Simulated response" />
    </Card>}
    {picker.sheet}
    {showDate && <DateControl date={draft.date} today={today} close={() => setShowDate(false)}
      choose={(date) => { patch({ date }); setShowDate(false); }} />}
  </PreviewDetail>;
}
