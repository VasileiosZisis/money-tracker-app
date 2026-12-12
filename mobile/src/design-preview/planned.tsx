import { useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";

import { Action, Card, Columns, Content, Copy, Feedback, Field, Metric, MoneyRow, Segments, SelectionSheet, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { usePreview } from "./context";
import { currentMonth, type Occurrence, type Plan, type RecordItem } from "./fixtures";
import { fixturePlanStatus, handlePlan, positiveAmount, previewLocalDate, undoPlan } from "./preview-model";
import { confirm, hasPreviewData, MonthControl, PreviewDetail, ScreenState, useClassification } from "./preview-ui";
import { signed } from "./transactions";

const usd = (amount: string) => formatMoney(amount, "USD");
const planTypes = ["All", "Bills", "Income"] as const;
const states = ["Active", "Inactive"] as const;
const planType = (type: Plan["type"]) => type === "Bill" ? "Expense" as const : "Income" as const;
const scheduled = (month: string, day: string) => month + "-" + day.padStart(2, "0");

export function Planned() {
  const { data, scene, open, plannedTarget } = usePreview();
  const classification = useClassification();
  const scroll = useWorkspaceScroll("Planned");
  const [section, setSection] = useState<"Monthly" | "Manage plans">("Monthly");
  const [month, setMonth] = useState(plannedTarget?.month ?? currentMonth);
  const [type, setType] = useState<typeof planTypes[number]>("All");
  const [filter, setFilter] = useState<typeof states[number]>("Active");
  const [showHandled, setShowHandled] = useState(true);
  const monthly = section === "Monthly";
  const allowed = data.templates.filter((plan) => {
    if (scene === "Empty" || (type !== "All" && (type === "Bills" ? plan.type !== "Bill" : plan.type !== "Income"))) return false;
    return monthly ? (month === currentMonth && !plan.inactive) || plan.eligibleMonth === month || Boolean(data.occurrences[`${month}/${plan.id}`])
      : !plan.inactive === (filter === "Active");
  }).sort((a, b) => Number(a.day) - Number(b.day) || a.name.localeCompare(b.name));

  function renderPlan(plan: Plan, occurrence?: Occurrence) {
    const record = data.records.find((row) => row.id === occurrence?.recordId);
    const status = occurrence ? occurrence.origin === "Skipped" ? "Skipped" : plan.type === "Bill" ? "Paid" : "Received"
      : fixturePlanStatus(month, plan.day, previewLocalDate(data.zone));
    const plannedLabel = plan.historical || month < currentMonth ? "Current recurring amount" : "Planned";
    return <MoneyRow key={plan.id} title={classification.name(plan.category)}
      subtitle={[plan.name, classification.sub(plan.subcategory)].filter(Boolean).join(" · ")}
      status={monthly ? [formatLocalDate(scheduled(month, plan.day)), status, record ?
        ["Actual", (record.amount !== plan.amount || month < currentMonth) && `${plannedLabel} ${usd(plan.amount)}`].filter(Boolean).join(" · ") : plannedLabel].join(" · ") :
        `Day ${plan.day} each month · ${filter}`}
      statusTone={monthly && status === "Overdue" ? "warning" : record ? "success" : undefined}
      icon={plan.type === "Bill" ? "planned" : "income"} amount={usd(record?.amount ?? plan.amount)}
      onPress={() => open(monthly ? { kind: "monthly-plan", id: plan.id, month } : { kind: "template", id: plan.id })} />;
  }

  return <Content {...scroll}>
    <Segments options={["Monthly", "Manage plans"] as const} value={section} choose={setSection} label="Planned view" />
    <Action label="Add planned item" kind="primary" onPress={() => open({ kind: "template" })} />
    {monthly && <>
      <MonthControl month={month} choose={setMonth} />
      <Card title="Pending this month">
        {!hasPreviewData(scene) || data.revised || month !== currentMonth ? <Feedback text="Pending totals are unavailable for this reference view." /> :
          <Columns><View style={{ flex: 1 }}><Metric label="Bills to pay / reserved" value={scene === "Empty" ? "$0.00" : "$915.00"} /></View>
            <View style={{ flex: 1 }}><Metric label="Expected income" value={scene === "Empty" ? "$0.00" : "$225.00"} /></View></Columns>}
      </Card>
    </>}
    <Segments options={planTypes} value={type} choose={setType} label="Planned item type" />
    {monthly ? <Action kind="text" label={showHandled ? "Hide handled items" : "Show handled items"} selected={showHandled} onPress={() => setShowHandled((value) => !value)} />
      : <Segments options={states} value={filter} choose={setFilter} label="Recurring status" />}
    <ScreenState />
    {hasPreviewData(scene) && (!allowed.length ? <Card><Feedback text="No fictional planned items are available in this view." /></Card> :
      (["Bill", "Income"] as const).map((kind) => {
        const group = allowed.filter((plan) => plan.type === kind);
        if (!group.length) return null;
        const pending = group.filter((plan) => !data.occurrences[`${month}/${plan.id}`]);
        const handled = group.filter((plan) => !!data.occurrences[`${month}/${plan.id}`]);
        return <Card key={kind} title={kind === "Bill" ? "Bills" : "Income"}>
          {monthly ? <>
            <Copy variant="label">Pending</Copy>
            {pending.length ? pending.map((plan) => renderPlan(plan)) : <Feedback text="No pending items." />}
            {showHandled && <><Copy variant="label">Handled</Copy>
              {handled.length ? handled.map((plan) => renderPlan(plan, data.occurrences[`${month}/${plan.id}`])) : <Feedback text="No handled items." />}</>}
          </> : group.map((plan) => renderPlan(plan))}
        </Card>;
      }))}
  </Content>;
}

export function MonthlyPlan({ id, month, active }: { id: string; month: string; active: boolean }) {
  const { data, setData, open, close } = usePreview();
  const classification = useClassification();
  const plan = data.templates.find((item) => item.id === id);
  const key = `${month}/${id}`;
  const occurrence = data.occurrences[key];
  const row = data.records.find((item) => item.id === occurrence?.recordId);
  const pendingEdit = occurrence?.origin === "Generated" && !!row && data.pending?.id === row.id;
  const undoEffect = occurrence?.origin === "Generated" ? "Undo deletes the generated transaction and removes handling for this month."
    : occurrence?.origin === "Linked" ? "Undo keeps the existing transaction and removes only the link and handling state."
    : "Undo removes only the skipped state. No transaction is affected.";
  return <PreviewDetail title="Monthly planned item" active={active}>
    {!plan ? <Feedback text="This fictional recurring item is unavailable." /> : <>
      <Card title={classification.name(plan.category)}>
        <Copy>{plan.name} · {formatPeriod(month)}</Copy>
        {row && <MoneyRow title="Actual amount" subtitle={formatLocalDate(row.date)} amount={usd(row.amount)} />}
        <MoneyRow title={plan.historical || month < currentMonth ? "Current recurring amount" : "Planned amount"} amount={usd(plan.amount)} />
        <MoneyRow title="Scheduled date" subtitle={formatLocalDate(scheduled(month, plan.day))} />
        <MoneyRow title="Status" subtitle={occurrence?.origin ?? fixturePlanStatus(month, plan.day, previewLocalDate(data.zone))} />
      </Card>
      {occurrence ? <>
        {row && <Action label="View associated transaction" onPress={() => open({ kind: "transaction", id: row.id })} />}
        {pendingEdit && <Feedback text="Resolve the interrupted transaction edit before undoing generated handling." />}
        <Action label={`Undo ${occurrence.origin.toLowerCase()} handling`} disabled={pendingEdit} kind="danger" onPress={() => confirm(
          "Undo handling?", undoEffect, "Undo handling", () => { setData((state) => undoPlan(state, key)); close(); }, true)} />
      </> : month === currentMonth ? <>
        <Action kind="primary" label={plan.type === "Bill" ? "Mark as paid" : "Mark as received"} onPress={() => open({ kind: "mark-plan", id, month })} />
        <Action label="Link existing transaction" onPress={() => open({ kind: "link-plan", id, month })} />
        <Action kind="text" label="Skip this month" onPress={() => confirm("Skip this month?",
          `This removes the item from ${plan.type === "Bill" ? "reserved bills" : "expected income"} for ${formatPeriod(month)}. No transaction is created. The recurring plan remains active.`,
          "Skip this month", () => { setData((state) => handlePlan(state, key, "Skipped")); close(); })} />
      </> : <Feedback text="Handling is unavailable for this reference month." />}
    </>}
  </PreviewDetail>;
}

export function PlanHandling({ id, month, active, link }: { id: string; month: string; active: boolean; link: boolean }) {
  const { data, setData, close, nextId } = usePreview();
  const classification = useClassification();
  const plan = data.templates.find((item) => item.id === id);
  const [amount, setAmount] = useState(plan?.amount ?? "");
  const accountToday = previewLocalDate(data.zone);
  const [date, setDate] = useState(accountToday);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const used = new Set(Object.values(data.occurrences).map((occurrence) => occurrence.recordId));
  const candidates = data.records.filter((row) => !!plan && row.date.startsWith(month)
    && row.type === planType(plan.type) && !used.has(row.id))
    .sort((a, b) => Number(b.category === plan?.category) - Number(a.category === plan?.category) || b.date.localeCompare(a.date));
  const submitting = useRef(false);
  const key = `${month}/${id}`;
  function save() {
    if (!plan || submitting.current || data.occurrences[key]) return;
    if (link) {
      const row = candidates.find((candidate) => candidate.id === selected);
      if (!row) { setError("Choose an eligible transaction."); return; }
      submitting.current = true;
      setData((state) => handlePlan(state, key, "Linked", row));
    } else {
      const normalized = positiveAmount(amount);
      if (!normalized || !date.startsWith(month) || date > accountToday ||
        !/^\d{4}-\d{2}-(0[1-9]|[12]\d|3[01])$/.test(date)) {
        setError("Enter a positive amount and an eligible date in the selected month."); return;
      }
      const row: RecordItem = { id: nextId(), type: planType(plan.type), category: plan.category, subcategory: plan.subcategory,
        amount: normalized, date, source: plan.source, note: plan.note };
      submitting.current = true;
      setData((state) => handlePlan(state, key, "Generated", row));
    }
    close();
  }
  return <PreviewDetail title={link ? "Link transaction" : plan?.type === "Bill" ? "Mark as paid" : "Mark as received"}
    active={active} edit dirty={!!selected || amount !== plan?.amount || date !== accountToday}
    onSave={plan && (!link || candidates.length > 0) ? { label: link ? "Confirm link" : "Confirm actual transaction", run: save } : undefined}>
    {!!error && <Copy tone="destructive" accessibilityLiveRegion="polite">{error}</Copy>}
    {plan && <Card title={plan.name}>
      {link ? <>
        <Copy>Select one eligible fictional transaction. No new transaction will be created.</Copy>
        {!candidates.length && <Feedback text="No eligible transactions. Go back to mark the item or skip it." />}
        {candidates.map((row) => <MoneyRow key={row.id} selected={selected === row.id} title={classification.name(row.category)}
          subtitle={[classification.sub(row.subcategory), row.source, formatLocalDate(row.date)].filter(Boolean).join(" · ")}
          amount={signed(row)} icon={row.type === "Expense" ? "expense" : "income"} onPress={() => setSelected(row.id)} />)}
      </> : <>
        <Copy>One fictional transaction will be created. The recurring plan stays unchanged.</Copy>
        <Field label="Actual amount" amount currency="USD" placeholder="0.00" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={16} />
        <Field label="Actual date (YYYY-MM-DD)" value={date} onChangeText={setDate} maxLength={10} />
        <Copy>{[classification.name(plan.category), classification.sub(plan.subcategory), plan.source, plan.note].filter(Boolean).join(" · ")}</Copy>
      </>}
    </Card>}
  </PreviewDetail>;
}

export function TemplateEditor({ id, active }: { id?: string; active: boolean }) {
  const { data, setData, close, nextId } = usePreview();
  const classification = useClassification();
  const original = data.templates.find((plan) => plan.id === id);
  const [draft, setDraft] = useState<Plan>(original ?? { id: "", type: "Bill", name: "", category: "", day: "1", amount: "" });
  const [editing, setEditing] = useState(!original);
  const [error, setError] = useState("");
  const [dayOpen, setDayOpen] = useState(false);
  const picker = usePicker();
  const patch = (item: Partial<Plan>) => setDraft((value) => ({ ...value, ...item }));
  function save() {
    const amount = positiveAmount(draft.amount);
    if (!amount || !draft.name.trim() || !draft.category) { setError("Enter an amount, name and category."); return; }
    const entry = { ...draft, id: draft.id || nextId(), name: draft.name.trim(), amount };
    setData((state) => ({ ...state, revised: true, templates: [...state.templates.filter((plan) => plan.id !== entry.id), entry] }));
    close();
  }
  function changeLifecycle(remove: boolean) {
    if (!original) return;
    const label = remove ? "Delete recurring item" : original.inactive ? "Activate recurring item" : "Deactivate recurring item";
    confirm(label + "?", remove ? "The fictional recurring item and its occurrence links are removed. Existing transactions remain."
      : original.inactive ? "The plan can contribute to pending amounts again." : "The plan stops contributing to pending items. Existing handled months remain visible.",
    label, () => {
      setData((state) => ({ ...state, revised: true,
        templates: remove ? state.templates.filter((plan) => plan.id !== id) :
          state.templates.map((plan) => plan.id === id ? { ...plan, inactive: !plan.inactive } : plan),
        occurrences: remove ? Object.fromEntries(Object.entries(state.occurrences).filter(([key]) => !key.endsWith("/" + id))) : state.occurrences,
      }));
      close();
    }, remove);
  }
  return <PreviewDetail title={editing ? original ? "Edit planned item" : "Add planned item" : "Recurring planned item"} active={active}
    edit={editing} dirty={editing && (original ? JSON.stringify(original) !== JSON.stringify(draft) : !!(draft.name || draft.category || draft.amount || draft.source || draft.note || draft.type !== "Bill" || draft.day !== "1"))}
    onSave={editing ? { label: original ? "Save changes" : "Save planned item", run: save } : undefined}>
    {!!error && <Copy tone="destructive" accessibilityLiveRegion="polite">{error}</Copy>}
    {editing ? <>
      {!original && <Segments options={["Bill", "Income"] as const} value={draft.type}
        choose={(value) => patch({ type: value, category: "", subcategory: undefined })} label="Planned item type" />}
      <Card>
        <Field label="Monthly amount" amount currency="USD" placeholder="0.00" value={draft.amount} onChangeText={(value) => patch({ amount: value })} keyboardType="decimal-pad" maxLength={16} />
        <Field label="Plan name" value={draft.name} onChangeText={(name) => patch({ name })} maxLength={100} />
      </Card>
      <Card title="Classification and timing">
        <Action kind="selector" fieldLabel="Category" label={draft.category ? classification.name(draft.category) : "Choose category"} onPress={() => picker.open({
          title: "Category", options: classification.options(planType(draft.type)), selected: draft.category,
          choose: (value) => patch({ category: value, subcategory: value === draft.category ? draft.subcategory : undefined }),
        })} />
        <Action kind="selector" fieldLabel="Subcategory" label={classification.sub(draft.subcategory) ?? "None"} disabled={!draft.category} onPress={() => picker.open({
          title: "Subcategory", options: [{ id: "", label: "None" }, ...classification.subOptions(draft.category)], selected: draft.subcategory,
          choose: (value) => patch({ subcategory: value || undefined }),
        })} />
        <Action kind="selector" fieldLabel={draft.type === "Bill" ? "Due day" : "Expected day"} label={`Day ${draft.day} each month`}
          onPress={() => setDayOpen(true)} />
      </Card>
      <Card title="Optional details">
        <Field label="Source" maxLength={120} value={draft.source ?? ""} onChangeText={(source) => patch({ source })} />
        <Field label="Note" maxLength={500} multiline value={draft.note ?? ""} onChangeText={(note) => patch({ note })} />
      </Card>
    </> : <>
      <Card title={classification.name(draft.category)}>
        <Copy>{draft.name} · {draft.type} · {draft.inactive ? "Inactive" : "Active"}</Copy>
        <MoneyRow title={`Day ${draft.day} each month`} amount={usd(draft.amount)} />
        <Copy>{[classification.sub(draft.subcategory), draft.source, draft.note].filter(Boolean).join(" · ")}</Copy>
      </Card>
      <Action label="Edit recurring item" onPress={() => setEditing(true)} />
      <Action label={draft.inactive ? "Activate recurring item" : "Deactivate recurring item"} onPress={() => changeLifecycle(false)} />
      <Action label="Delete recurring item" kind="danger" onPress={() => changeLifecycle(true)} />
    </>}
    {picker.sheet}
    {dayOpen && <PlanDay selected={draft.day} close={() => setDayOpen(false)}
      choose={(day) => { patch({ day }); setDayOpen(false); }} />}
  </PreviewDetail>;
}

function PlanDay({ selected, close, choose }: { selected: string; close: () => void; choose: (day: string) => void }) {
  const { width, fontScale } = useWindowDimensions();
  const grid = width >= 392 && fontScale <= 1.15;
  return <SelectionSheet title="Recurring day of month" close={close}><Content>
    <View style={grid ? { flexDirection: "row", flexWrap: "wrap", gap: 4 } : { gap: 4 }}>
      {Array.from({ length: 28 }, (_, index) => String(index + 1)).map((day) => <View key={day} style={grid ? { width: 48 } : undefined}>
        <Action label={grid ? day : `Day ${day}`} accessibilityLabel={`Day ${day}`} kind={grid ? "secondary" : "sheetRow"}
          selected={day === selected} onPress={() => choose(day)} />
      </View>)}
    </View>
  </Content></SelectionSheet>;
}
