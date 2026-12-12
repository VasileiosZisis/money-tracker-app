import { useRef, useState } from "react";

import { Action, Card, Content, Copy, Feedback, MoneyRow, Segments, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { appearances, useAppearance } from "@/theme/appearance";
import { usePreview } from "./context";
import { currentMonth } from "./fixtures";
import { previewLocalDate, type Scene } from "./preview-model";
import { confirm, MonthControl, PreviewDetail, useClassification } from "./preview-ui";
import { checkSampleMapping, optional, previewSampleRows, required, sampleColumns, suggested } from "./sample-import";

const scenarios: readonly Scene[] = ["Reference", "Over 100%", "Empty", "Loading", "Read error", "Limited history", "Long amounts"];
const zones = ["America/Chicago", "America/Los_Angeles", "America/New_York", "Europe/Chisinau", "Europe/London", "Europe/Paris", "UTC"];
const appearanceIcons = { System: "system", Light: "sun", Dark: "moon" } as const;
const exportOutcomes = ["Success", "Cancelled", "Error"] as const;

export function Settings() {
  const { data, setData, scene, setScene, reset, open } = usePreview();
  const { preference, choose } = useAppearance();
  const scroll = useWorkspaceScroll("Settings");
  const picker = usePicker();
  const [zone, setZone] = useState<string>();
  const [month, setMonth] = useState(currentMonth);
  const [exportOutcome, setExportOutcome] = useState<typeof exportOutcomes[number]>("Success");
  const [exportMessage, setExportMessage] = useState("");
  function simulateExport() {
    if (exportOutcome === "Cancelled") setExportMessage("Fictional export cancelled.");
    else if (exportOutcome === "Error") setExportMessage("Fictional export failed. You can try again.");
    else if (scene === "Empty" || !data.records.some((row) => row.date.startsWith(month))) {
      setExportMessage(`No fictional transactions for ${formatPeriod(month)}.`);
    } else setExportMessage(`Fictional export confirmed for ${formatPeriod(month)}.`);
  }
  return <Content {...scroll}>
    <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Account</Copy>
    <Card title="Google account">
      <Copy>Fictional review account</Copy>
      <MoneyRow title="Base currency" subtitle="Read-only" amount="USD" />
    </Card>
    <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Preferences</Copy>
    <Card title="Account time zone">
      <Action kind="selector" label={zone ?? data.zone} onPress={() => picker.open({ title: "Time zone",
        options: zones.map((id) => ({ id, label: id })), selected: zone ?? data.zone,
        choose: (value) => setZone(value === data.zone ? undefined : value) })} />
      <Copy variant="small" tone="mutedForeground">Fictional calendar today · {formatLocalDate(previewLocalDate(data.zone))}. Reference financial snapshots use Dec 10.</Copy>
      {zone && <>
        <Action kind="primary" label="Save time zone" onPress={() => { setData((state) => ({ ...state, zone })); setZone(undefined); }} />
        <Action kind="text" label="Cancel time-zone change" onPress={() => setZone(undefined)} />
      </>}
    </Card>
    <Card title="Appearance"><Segments options={appearances} value={preference} choose={choose} label="Appearance" icons={appearanceIcons} /></Card>
    <Copy variant="small" tone="mutedForeground" accessibilityRole="header">Data Management</Copy>
    <Card title="CSV import">
      <Copy>Review column mapping, classifications and invalid rows before confirming. Maximum 10,000 rows.</Copy>
      <Action label="Choose sample CSV" onPress={() => open({ kind: "import" })} />
    </Card>
    <Card title="CSV export">
      <Copy>One selected month of transactions, including date, type, classification, amount, Source and Note.</Copy>
      <MonthControl month={month} choose={(value) => { setMonth(value); setExportMessage(""); }} />
      <Segments options={exportOutcomes} value={exportOutcome} label="Simulated export response"
        choose={(value) => { setExportOutcome(value); setExportMessage(""); }} />
      <Action label="Simulate export CSV" onPress={simulateExport} />
      {exportMessage && <Feedback text={exportMessage} />}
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

export function ImportDetail({ active }: { active: boolean }) {
  const { setData, nextId, goHistory } = usePreview();
  const classification = useClassification();
  const [step, setStep] = useState(0);
  const [columns, setColumns] = useState(suggested);
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [issue, setIssue] = useState("");
  const [simulateInterruption, setSimulateInterruption] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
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
      if (simulateInterruption && !interrupted) {
        setInterrupted(true);
        setIssue("Fictional confirmation interrupted before import. Retry this preview when ready.");
        return;
      }
      submitted.current = true;
      const imported = ready.flatMap((row) => row.amount ? [{ id: nextId(), type: row.type, category,
        subcategory: validSubcategory ? subcategory : undefined, amount: row.amount, date: row.date, source: row.source, note: row.note }] : []);
      if (imported.length) setData((state) => ({ ...state, revised: true, records: [...imported, ...state.records] }));
    }
    setStep(step + 1);
  }
  return <PreviewDetail title="CSV import" active={active} edit dirty={step > 0 && step < 4}
    onSave={step < 4 ? { label: ["Use sample CSV", "Review mapped rows", "Review import", interrupted ? "Retry fictional import" : "Confirm fictional import"][step], run: next } : undefined}>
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
      <Action kind="text" label="Change mapping" onPress={() => { setInterrupted(false); setStep(1); }} />
      {!interrupted && <Action kind="text" label={simulateInterruption ? "Use a normal confirmation" : "Simulate an interruption"}
        onPress={() => setSimulateInterruption(!simulateInterruption)} />}
    </Card>}
    {step === 4 && <Card title="Fictional import complete">
      <MoneyRow title="Imported" amount={String(ready.length)} monetary={false} />
      <MoneyRow title="Skipped invalid" amount={String(rows.length - ready.length)} monetary={false} />
      <MoneyRow title="New classifications" amount="0" monetary={false} />
      {ready.length > 0 && <Action label="View transactions" onPress={() => goHistory(ready[0].date.slice(0, 7))} />}
    </Card>}
    {picker.sheet}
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
