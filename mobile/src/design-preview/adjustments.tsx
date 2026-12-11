import { useState } from "react";

import { Action, Card, Copy, Feedback, Field, MoneyRow } from "@/components/native-ui";
import { formatMoney, formatPeriod } from "@/finance/format";
import { usePreview } from "./context";
import { completedMonths } from "./fixtures";
import { positiveAmount } from "./preview-model";
import { confirm, MonthControl, PreviewDetail } from "./preview-ui";

export function Adjustments({ active }: { active: boolean }) {
  const { data, open } = usePreview();
  return <PreviewDetail title="Balance adjustments" active={active}>
    <Card>
      <Copy>Adjustments recorded for completed months change Total Balance only.</Copy>
      <Action label="Add balance adjustment" kind="primary" onPress={() => open({ kind: "adjustment" })} />
    </Card>
    <Card title="Recorded for this scenario">
      {data.adjustments.length ? data.adjustments.map((entry) => <MoneyRow key={entry.id} title={formatPeriod(entry.month)}
        amount={formatMoney(entry.amount, "USD")} subtitle={entry.note} onPress={() => open({ kind: "adjustment", id: entry.id })} />)
        : <Feedback text="No fictional balance adjustments." />}
    </Card>
  </PreviewDetail>;
}

export function AdjustmentEditor({ id, active }: { id?: string; active: boolean }) {
  const { data, setData, close, nextId } = usePreview();
  const original = data.adjustments.find((entry) => entry.id === id);
  const initialMonth = original?.month ?? "2026-11";
  const [month, setMonth] = useState(initialMonth);
  const [amount, setAmount] = useState(original?.amount ?? "");
  const [note, setNote] = useState(original?.note ?? "");
  const [error, setError] = useState("");
  const dirty = month !== initialMonth || amount !== (original?.amount ?? "") || note !== (original?.note ?? "");
  function save() {
    const value = positiveAmount(amount);
    if (!value || !completedMonths.some((id) => id === month)) {
      setError("Enter a positive amount and choose a completed month."); return;
    }
    confirm("Save balance adjustment?", `${formatMoney(value, "USD")} in ${formatPeriod(month)} changes only the completed-month ledger.`, "Save adjustment", () => {
      const entry = { id: id ?? nextId(), month, amount: value, note: note.trim() };
      setData((state) => ({ ...state, revised: true, adjustments: [...state.adjustments.filter((item) => item.id !== entry.id), entry] }));
      close();
    });
  }
  return <PreviewDetail title={id ? "Edit balance adjustment" : "Add balance adjustment"} active={active} edit dirty={dirty}
    onSave={{ label: "Review adjustment", run: save }}>
    {!!error && <Copy tone="destructive" accessibilityLiveRegion="polite">{error}</Copy>}
    <Card title="Completed month">
      <MonthControl month={month} choose={setMonth} choices={completedMonths} />
      <Field label="Positive amount" amount currency="USD" placeholder="0.00" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={16} />
      <Field label="Note (optional)" multiline value={note} onChangeText={setNote} maxLength={500} />
    </Card>
    {original && <Action label="Delete adjustment" kind="danger" onPress={() => confirm("Delete adjustment?",
      "This removes the fictional adjustment from Total Balance only.", "Delete adjustment", () => {
        setData((state) => ({ ...state, revised: true, adjustments: state.adjustments.filter((entry) => entry.id !== id) }));
        close();
      }, true)} />}
  </PreviewDetail>;
}
