import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { Keyboard, View, useWindowDimensions, type TextInput } from "react-native";
import type { PlanInput, PlanMutation, PlanType, Template } from "@/auth/planning-contract";
import { Action, Card, Content, Copy, DetailFrame, Feedback, Field, Segments, SelectionSheet, StatusLine, usePicker } from "@/components/native-ui";
import { normalizedAdjustmentAmount } from "./adjustment-draft";
import { useFinance } from "./finance-context";
import { planAmountError, useTemplate } from "./plan-detail";
import { closePlanScreen, PendingPlanNotice, usePlanSave } from "./plan-save";
import { FinancialSessionMessage } from "./read-states";

const labels = ["Bill", "Income"] as const;
const blank: PlanInput = { name: "", amount: "", day: 1, categoryId: "", subcategoryId: null, source: null, note: null };
const fieldOrder = ["amount", "name", "categoryId", "subcategoryId", "day", "source", "note"] as const;
type FieldName = typeof fieldOrder[number];

function planDraft(item: Template): PlanInput {
  return { name: item.name, amount: item.amount, day: item.day, categoryId: item.category.id,
    subcategoryId: item.subcategory?.id ?? null, source: item.source, note: item.note };
}

function normalize(draft: PlanInput): PlanInput {
  return { ...draft, amount: normalizedAdjustmentAmount(draft.amount.trim()), name: draft.name.trim(),
    source: draft.source?.trim() || null, note: draft.note?.trim() || null };
}

function DayPicker({ day, choose, close }: { day: number; choose: (day: number) => void; close: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const columns = Math.min(7, Math.max(2, Math.floor((width - 72) / (48 * Math.max(1, fontScale)))));
  const days = Array.from({ length: 28 }, (_, index) => index + 1);
  return <SelectionSheet title="Recurring day" close={close}><Content>
    <Copy>Choose a day from 1 to 28 for each month.</Copy>
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {days.map((value) => <View key={value} style={{ width: `${100 / columns}%`, minWidth: 48, padding: 2 }}>
        <Action label={String(value)} accessibilityLabel={"Day " + value} selected={day === value} onPress={() => choose(value)} />
      </View>)}
    </View>
  </Content></SelectionSheet>;
}

export default function PlanEditorScreen() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const { scope } = useFinance();
  const id = typeof params.id === "string" ? params.id : undefined;
  const type = params.type === "BILL" || params.type === "INCOME" ? params.type : undefined;
  const query = useTemplate(type, id);
  if (!scope.ready) return <DetailFrame title="Planned item" close={closePlanScreen}><FinancialSessionMessage /></DetailFrame>;
  if (!id) return <Editor />;
  if (query.data) return <Editor key={id} item={query.data.item} reload={async () => {
    const next = await query.refetch();
    return next.isSuccess ? next.data.item : undefined;
  }} />;
  return <DetailFrame title="Edit planned item" close={closePlanScreen}>
    {!type ? <Feedback text="This plan is unavailable." /> : query.isPending ? <Feedback text="Loading plan…" busy />
      : <Feedback text="Couldn’t load the plan." retry={() => void query.refetch()} />}
  </DetailFrame>;
}

function Editor({ item, reload }: { item?: Template; reload?: () => Promise<Template | undefined> }) {
  const { scope, account } = useFinance();
  const [baseline, setBaseline] = useState(item);
  const [type, setType] = useState<PlanType>(item?.type ?? "BILL");
  const [draft, setDraft] = useState(() => item ? planDraft(item) : blank);
  const [dayOpen, setDayOpen] = useState(false);
  const [latest, setLatest] = useState<Template>();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const fields = useRef<Partial<Record<FieldName, ComponentRef<typeof TextInput> | null>>>({});
  const picker = usePicker();
  const categoryType = type === "BILL" ? "EXPENSE" : "INCOME";
  const categories = useQuery({ queryKey: ["finance", "categories", categoryType],
    queryFn: ({ signal }) => scope.categories(categoryType, signal), staleTime: 30_000, enabled: scope.ready });
  const selected = categories.data?.find((row) => row.id === draft.categoryId);
  const selectedSubcategory = selected?.subcategories.find((row) => row.id === draft.subcategoryId);
  const input = normalize(draft);
  const dirty = JSON.stringify(input) !== JSON.stringify(baseline ? planDraft(baseline) : blank) || (!baseline && type !== "BILL");
  const save = usePlanSave(closePlanScreen, dirty);
  const command: PlanMutation = baseline ? { operation: "plan.update", type, id: baseline.id, revision: baseline.revision, input }
    : { operation: "plan.create", type, input };
  const matchesPending = scope.canRetryMutation(command);
  const editingLocked = scope.savingWrite || save.pending;
  const success = baseline ? "Plan updated." : "Plan added.";

  function update<K extends keyof PlanInput>(field: K, value: PlanInput[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
    save.clear(field);
  }

  function chooseCategory() {
    Keyboard.dismiss();
    picker.open({ title: "Plan category", selected: draft.categoryId,
      options: (categories.data ?? []).filter((row) => !row.isArchived || row.id === baseline?.category.id)
        .map((row) => ({ id: row.id, label: row.name, detail: row.isArchived ? "Archived" : undefined })),
      choose: (id) => {
        if (id === draft.categoryId) return;
        setDraft((current) => ({ ...current, categoryId: id, subcategoryId: null }));
        save.clear("categoryId");
        save.clear("subcategoryId");
      } });
  }

  function chooseSubcategory() {
    if (!selected) return;
    Keyboard.dismiss();
    picker.open({ title: "Plan subcategory", selected: draft.subcategoryId ?? "",
      options: [{ id: "", label: "None" }, ...selected.subcategories.map((row) => ({ id: row.id, label: row.name }))],
      choose: (id) => update("subcategoryId", id || null) });
  }

  function submit() {
    const errors = {
      amount: planAmountError(input.amount),
      name: input.name ? undefined : "Enter a plan name.",
      categoryId: selected ? undefined : "Choose a category.",
      subcategoryId: input.subcategoryId && !selectedSubcategory ? "Choose an available subcategory or None." : undefined,
    };
    const first = fieldOrder.find((field) => errors[field as keyof typeof errors]);
    if (first) {
      save.setErrorFields(errors);
      fields.current[first]?.focus();
      return;
    }
    void save.send(command, success);
  }

  async function reviewLatest() {
    setRefreshing(true);
    setRefreshError(false);
    try {
      const current = await reload?.();
      if (current) setLatest(current);
      else setRefreshError(true);
    } finally { setRefreshing(false); }
  }

  return <DetailFrame title={baseline ? "Edit planned item" : "Add planned item"} close={closePlanScreen}
    closeLabel="Close" keyboardForm footer={<Action label={scope.savingWrite ? "Saving…" :
      matchesPending ? "Retry same save" : "Save"} kind="primary"
      disabled={save.disabled(command) || (!dirty && !!baseline)} onPress={submit} />}>
    <PendingPlanNotice onRecorded={(operation) => {
      if (operation === command.operation && matchesPending) save.finish(success);
    }} />
    {save.feedback}
    {save.stale && <Card title="Review current plan">
      {baseline && !latest && <Action label={refreshing ? "Refreshing…" : "Load current plan"} disabled={refreshing}
        onPress={() => void reviewLatest()} />}
      {refreshError && <Feedback text="The current plan couldn’t be loaded. It may have been deleted." />}
      {latest && <>
        <Copy>{latest.name} · Day {latest.day} · {latest.category.name}</Copy>
        <Copy>{latest.amount} {account.currency}{latest.subcategory ? " · " + latest.subcategory.name : ""}</Copy>
        {latest.source && <Copy>{latest.source}</Copy>}
        {latest.note && <Copy selectable>{latest.note}</Copy>}
        <Action label="Keep draft and use current revision" onPress={() => {
          setBaseline(latest);
          setLatest(undefined);
          save.reset();
        }} />
      </>}
    </Card>}
    {!baseline && !editingLocked && <Segments label="Financial type" options={labels} value={type === "BILL" ? "Bill" : "Income"}
      choose={(label) => {
        if (editingLocked) return;
        if ((label === "Bill") === (type === "BILL")) return;
        setType(label === "Bill" ? "BILL" : "INCOME");
        setDraft((current) => ({ ...current, categoryId: "", subcategoryId: null }));
        save.clear("categoryId");
        save.clear("subcategoryId");
      }} />}
    <Card>
      <Field label={`Monthly amount · ${account.currency}`} amount currency={account.currency}
        keyboardType="decimal-pad" maxLength={15} value={draft.amount} placeholder="0.00"
        inputRef={(ref) => { fields.current.amount = ref; }} editable={!editingLocked}
        errorPosition="before" error={save.errorFields?.amount} onChangeText={(text) => update("amount", text.replace(",", "."))} />
    </Card>
    <Card title="Plan details">
      <Field label="Name" value={draft.name} onChangeText={(text) => update("name", text)} maxLength={120}
        inputRef={(ref) => { fields.current.name = ref; }} editable={!editingLocked} errorPosition="before" error={save.errorFields?.name} />
      <Action label={selected?.name ?? (draft.categoryId === baseline?.category.id ? baseline?.category.name : undefined) ?? "Choose category"}
        fieldLabel="Category" kind="selector" disabled={!categories.data || editingLocked} onPress={chooseCategory} />
      {save.errorFields?.categoryId && <StatusLine text={save.errorFields.categoryId} tone="destructive" />}
      <Action label={selectedSubcategory?.name ?? (draft.subcategoryId ? baseline?.subcategory?.name ?? "Unavailable" : "None")}
        fieldLabel="Subcategory · optional" kind="selector" disabled={!selected || editingLocked} onPress={chooseSubcategory} />
      {save.errorFields?.subcategoryId && <StatusLine text={save.errorFields.subcategoryId} tone="destructive" />}
      <Action label={"Day " + draft.day} fieldLabel={type === "BILL" ? "Recurring due day" : "Recurring expected day"}
        kind="selector" disabled={editingLocked} onPress={() => { Keyboard.dismiss(); setDayOpen(true); }} />
      {save.errorFields?.day && <StatusLine text={save.errorFields.day} tone="destructive" />}
      {categories.isPending && <Feedback text="Loading categories…" busy />}
      {categories.isError && <Feedback text="Couldn’t refresh categories." retry={() => void categories.refetch()} />}
      <Action label="Manage categories" kind="text" disabled={scope.savingWrite || save.pending} onPress={() =>
        router.push({ pathname: "/manage-categories", params: { type: categoryType } })} />
    </Card>
    <Card title="Optional details">
      <Field label="Source" value={draft.source ?? ""} onChangeText={(text) => update("source", text)}
        maxLength={120} errorPosition="before" error={save.errorFields?.source} editable={!editingLocked} />
      <Field label="Note" value={draft.note ?? ""} onChangeText={(text) => update("note", text)}
        maxLength={500} multiline errorPosition="before" error={save.errorFields?.note} editable={!editingLocked} />
    </Card>
    {dayOpen && <DayPicker day={draft.day} close={() => setDayOpen(false)}
      choose={(day) => { update("day", day); setDayOpen(false); }} />}
    {picker.sheet}
  </DetailFrame>;
}
