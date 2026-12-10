import { useRef, useState } from "react";

import { Action, Card, Content, Copy, Feedback, MoneyRow, Segments, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { appearances, useAppearance } from "@/theme/appearance";
import { usePreview } from "./context";
import { currentMonth } from "./fixtures";
import type { Scene } from "./preview-model";
import { confirm, MonthControl, PreviewDetail, useClassification } from "./preview-ui";
import { checkSampleMapping, optional, previewSampleRows, required, sampleColumns, suggested } from "./sample-import";

const scenarios: readonly Scene[] = ["Reference", "Over 100%", "Empty", "Loading", "Read error", "Limited history"];
const zones = ["America/Chicago", "America/Los_Angeles", "America/New_York", "Europe/Chisinau", "Europe/London", "Europe/Paris", "UTC"];

export function Settings() {
  const { data, scene, setScene, reset, open } = usePreview();
  const { preference, choose } = useAppearance();
  const scroll = useWorkspaceScroll("Settings");
  const picker = usePicker();
  return <Content {...scroll}>
    <Card title="Account">
      <Copy>Signed in with Google</Copy>
      <MoneyRow title="Base currency" subtitle="Read-only" amount="USD" />
    </Card>
    <Card title="Account time zone">
      <Copy>{data.zone}</Copy>
      <Copy variant="small" tone="mutedForeground">Controls today, month boundaries, planned status and forecasts for the account.</Copy>
      <Action label="Change time zone" onPress={() => open({ kind: "time-zone" })} />
    </Card>
    <Card title="Appearance"><Segments options={appearances} value={preference} choose={choose} label="Appearance" /></Card>
    <Card title="CSV import">
      <Copy>Review column mapping, classifications and invalid rows before confirming. Maximum 10,000 rows.</Copy>
      <Action label="Choose sample CSV" onPress={() => open({ kind: "import" })} />
    </Card>
    <Card title="CSV export">
      <Copy>One selected month of transactions, including date, type, classification, amount, Source and Note.</Copy>
      <Action label="Choose month to export" onPress={() => open({ kind: "export" })} />
    </Card>
    <Card title="Sign out"><Action label="Sign out of fictional account" kind="danger" onPress={() => open({ kind: "sign-out" })} /></Card>
    <Card title="Fictional scenarios">
      <Action label={scene} onPress={() => picker.open({ title: "Preview scenario", ordered: true,
        options: scenarios.map((item) => ({ id: item, label: item })), selected: scene, choose: (value) => setScene(value as Scene),
      })} />
      <Action label="Reset fictional state" onPress={() => confirm("Reset fictional state?",
        "Fictional records, navigation and drafts return to their starting state. Your device appearance choice stays selected.",
        "Reset", reset)} />
    </Card>
    {picker.sheet}
  </Content>;
}

export function TimeZoneDetail({ active }: { active: boolean }) {
  const { data, setData, close } = usePreview();
  const [zone, setZone] = useState(data.zone);
  const picker = usePicker();
  return <PreviewDetail title="Account time zone" active={active} dirty={zone !== data.zone} edit
    onSave={{ label: "Save time zone", run: () => { setData((state) => ({ ...state, zone })); close(); } }}>
    <Card title="Financial clock">
      <Copy>The account time zone determines dates and month boundaries. The reference scenario keeps its fixed review date.</Copy>
      <Action label={zone} onPress={() => picker.open({ title: "Time zone", options: zones.map((id) => ({ id, label: id })), selected: zone, choose: setZone })} />
    </Card>
    {picker.sheet}
  </PreviewDetail>;
}

export function ImportDetail({ active }: { active: boolean }) {
  const { setData, nextId, goHistory } = usePreview();
  const classification = useClassification();
  const [step, setStep] = useState(0);
  const [columns, setColumns] = useState(suggested);
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [issue, setIssue] = useState("");
  const picker = usePicker();
  const submitted = useRef(false);
  const rows = previewSampleRows(columns);
  const ready = rows.filter((row) => row.amount && !row.issues.length);
  const categories = classification.options("Expense");
  const validCategory = categories.some((option) => option.id === category);
  const subcategories = classification.subOptions(category, "Expense");
  const validSubcategory = Boolean(columns.subcategory && subcategories.some((option) => option.id === subcategory));
  const labels = ["Select CSV", "Map columns", "Resolve classifications", "Review import", "Import result"];
  function next() {
    setIssue("");
    if (step === 1 && !checkSampleMapping(columns)) { setIssue("Map the required fields without reusing a column."); return; }
    if ((step === 2 || step === 3) && ready.length > 0 && !validCategory) { setIssue("Choose an active expense category."); return; }
    if (step === 3) {
      if (submitted.current) return;
      submitted.current = true;
      const imported = ready.flatMap((row) => row.amount ? [{ id: nextId(), type: row.type, category,
        subcategory: validSubcategory ? subcategory : undefined, amount: row.amount, date: row.date, source: row.source, note: row.note }] : []);
      if (imported.length) setData((state) => ({ ...state, revised: true, records: [...imported, ...state.records] }));
    }
    setStep(step + 1);
  }
  return <PreviewDetail title="CSV import" active={active} edit dirty={step > 0 && step < 4}
    onSave={step < 4 ? { label: ["Use sample CSV", "Review mapped rows", "Review import", "Confirm fictional import"][step], run: next } : undefined}>
    <Copy variant="small" tone="mutedForeground">Step {step + 1} of 5 · {labels[step]}</Copy>
    {issue && <Copy tone="destructive" accessibilityLiveRegion="polite">{issue}</Copy>}
    {step === 0 && <Card title="Sample transactions.csv"><Copy>Use the included two-row CSV scenario. It does not open files from your device.</Copy></Card>}
    {step === 1 && <Card title="Column mapping">
      <Copy>Match the headers from the sample. Tag and Tags can map to Subcategory.</Copy>
      {[...required, ...optional].map((id) => <MoneyRow key={id} title={id}
        subtitle={`${columns[id] || "Unmapped"} · ${required.some((field) => field === id) ? "Required" : "Optional"}`}
        onPress={() => picker.open({ title: `Map ${id}`, options: [{ id: "", label: "Unmapped" }, ...sampleColumns.map((label) => ({ id: label, label }))],
          selected: columns[id], choose: (value) => {
            setColumns((state) => ({ ...state, [id]: value }));
            if (id === "category" || id === "type") setCategory("");
            if (id === "category" || id === "type" || id === "subcategory") setSubcategory("");
          } })} />)}
    </Card>}
    {step === 2 && <Card title="Resolve classification">
      <Copy>{ready.length ? [ready[0].inputCategory, ready[0].inputSubcategory, "Expense"].filter(Boolean).join(" · ") : "No valid sample rows require classification."}</Copy>
      {ready.length > 0 && <Action label={validCategory ? classification.name(category) : "Choose destination category"} onPress={() => picker.open({ title: "Destination category",
        options: categories, selected: category, choose: (value) => { setCategory(value); setSubcategory(""); } })} />}
      {Boolean(ready.length && columns.subcategory) && <Action label={validSubcategory ? classification.sub(subcategory) ?? "Subcategory · None" : "Subcategory · None"} disabled={!validCategory} onPress={() => picker.open({
        title: "Destination subcategory", options: [{ id: "", label: "None" }, ...subcategories],
        selected: subcategory, choose: setSubcategory })} />}
    </Card>}
    {step === 3 && <Card title="Review 2 sample rows">
      {rows.map((row) => row.issues.length || !row.amount
        ? <MoneyRow key={row.row} title={`Row ${row.row} · Invalid`} subtitle={row.issues.join(" ")} />
        : <MoneyRow key={row.row} title={`Row ${row.row} · Ready to import`}
          subtitle={[formatLocalDate(row.date), "Expense", classification.name(category),
            validSubcategory && classification.sub(subcategory), row.source, row.note].filter(Boolean).join(" · ")}
          amount={formatMoney(row.amount, "USD")} />)}
      <Copy>{ready.length} ready. Existing records stay in place.</Copy>
      <Action label="Change mapping" onPress={() => setStep(1)} />
    </Card>}
    {step === 4 && <Card title="Fictional import complete">
      <MoneyRow title="Imported" amount={String(ready.length)} /><MoneyRow title="Skipped invalid" amount={String(rows.length - ready.length)} /><MoneyRow title="New classifications" amount="0" />
      {ready.length > 0 && <Action label="View transactions" onPress={() => goHistory(ready[0].date.slice(0, 7))} />}
    </Card>}
    {picker.sheet}
  </PreviewDetail>;
}

export function ExportDetail({ active }: { active: boolean }) {
  const [month, setMonth] = useState(currentMonth);
  const [exported, setExported] = useState(false);
  return <PreviewDetail title="CSV export" active={active}
    onSave={{ label: "Simulate export CSV", run: () => setExported(true) }}>
    <Card title="Export month">
      <MonthControl month={month} choose={(value) => { setMonth(value); setExported(false); }} />
      <Copy>Includes the selected month only. The preview creates and shares no files.</Copy>
      {exported && <Feedback text={`Fictional export confirmed for ${formatPeriod(month)}.`} />}
    </Card>
  </PreviewDetail>;
}

export function SignOutDetail({ active }: { active: boolean }) {
  const { reset } = usePreview();
  return <PreviewDetail title="Sign out" active={active}>
    <Card>
      <Copy>Simulate ending this device’s session. The preview resets to fresh fictional data.</Copy>
      <Action label="Confirm fictional sign-out" kind="danger" onPress={() => reset("Fictional sign-out complete.")} />
    </Card>
  </PreviewDetail>;
}
