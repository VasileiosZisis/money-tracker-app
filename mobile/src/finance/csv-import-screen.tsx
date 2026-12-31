import { uuid } from "expo";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, BackHandler, Platform, type ScrollView, View } from "react-native";

import { AccountApiError } from "@/auth/account-api";
import { csvFields, type CsvDecision, type CsvField, type CsvFinalReview, type CsvMapping, type CsvPreview, type CsvPreviewInput } from "@/auth/csv-contract";
import { Action, Card, Copy, DetailFrame, Feedback, Field, Segments, StatusLine, usePicker } from "@/components/native-ui";
import { csvChunkBytes, csvFileBytes, pickCsvFile, uploadCsvStream } from "./csv-files";
import { useFinance } from "./finance-context";
import { formatPeriod } from "./format";

type Step = "file" | "preview" | "classification" | "review";
const labels: Record<CsvField, string> = { localDate: "Date", type: "Type", category: "Category", subcategory: "Subcategory",
  amount: "Amount", source: "Source", note: "Note" };
const pageSize = 25;

function classificationCounts(categories: number, subcategories: number) {
  return `${categories} ${categories === 1 ? "category" : "categories"} and ${subcategories} ${subcategories === 1 ? "subcategory" : "subcategories"}`;
}

function PageControls({ count, page, setPage }: { count: number; page: number; setPage: (page: number) => void }) {
  if (count <= pageSize) return null;
  return <View style={{ gap: 6 }}>
    <Copy variant="small" tone="mutedForeground">Showing {page * pageSize + 1}–{Math.min(count, (page + 1) * pageSize)} of {count}</Copy>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Action label="Previous rows" disabled={page === 0} onPress={() => setPage(page - 1)} />
      <Action label="Next rows" disabled={(page + 1) * pageSize >= count} onPress={() => setPage(page + 1)} />
    </View>
  </View>;
}

function displayError(error: unknown) {
  if (error instanceof AccountApiError) {
    if (error.fieldErrors?.csv) return error.fieldErrors.csv;
    if (error.code === "STALE_RECORD") return "Account settings or classifications changed. Refresh preview and review the file again.";
    if (error.code === "RECORD_NOT_FOUND") return "This file review expired or was replaced. Choose the CSV again.";
    if (error.code === "RATE_LIMITED") return `Wait ${error.retryAfterSeconds ?? 60} seconds before trying again.`;
    if (error.code === "VALIDATION_FAILED") return "Check the classification choices, including category names, and try again.";
  }
  if (error instanceof Error && error.message === "CSV bytes exceeded") return "Choose a CSV of up to 32 MB and 10,000 rows.";
  if (error instanceof Error && error.message === "Empty CSV file") return "The selected CSV file is empty.";
  if (error instanceof Error && error.message === "Not a CSV file") return "Choose a CSV file with a .csv filename or a CSV file type.";
  return "Could not complete this step. Check your connection or file provider and try again.";
}

export function CsvImportScreen() {
  const { account } = useFinance();
  return <CsvImportFlow key={account.timeZone} />;
}

function CsvImportFlow() {
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const { scope, historyDrillRef } = useFinance();
  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<CsvPreviewInput>();
  const [preview, setPreview] = useState<CsvPreview>();
  const [review, setReview] = useState<CsvFinalReview>();
  const [decisions, setDecisions] = useState<Record<string, CsvDecision>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [page, setPage] = useState(0);
  const [rowsFilter, setRowsFilter] = useState<"All" | "Invalid">("All");
  const content = useRef<ComponentRef<typeof ScrollView>>(null);
  const picker = usePicker();
  const task = useRef<AbortController | null>(null);
  const ownership = useRef<{ draftId?: string; keep: boolean }>({ keep: Boolean(scope.pendingImport) });
  const latest = useRef(scope);
  const initial = useRef(false);
  const screenActive = useRef(true);
  useLayoutEffect(() => { latest.current = scope; }, [scope]);

  function changeStep(next: Step) { setPage(0); setStep(next); }

  async function work(operation: (signal: AbortSignal) => Promise<void>) {
    if (task.current || !latest.current.ready) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setMessage(undefined);
    try { await operation(controller.signal); }
    catch (error) { if (!controller.signal.aborted) setMessage(displayError(error)); }
    finally {
      if (task.current === controller) {
        task.current = null;
        if (screenActive.current) setBusy(false);
      }
    }
  }

  async function loadPreview(next: CsvPreviewInput, signal: AbortSignal) {
    const data = await latest.current.previewCsv(next, signal);
    if (signal.aborted) return;
    setPreview(data);
    changeStep("preview");
  }

  const chooseFile = useCallback(() => {
    void work(async (signal) => {
      const selected = await pickCsvFile();
      if (!selected) return;
      try {
        if (signal.aborted) return;
        const mimeType = selected.mimeType.toLowerCase();
        if (!selected.name.trim().toLowerCase().endsWith(".csv") && !mimeType.includes("csv") && !mimeType.includes("comma-separated-values")) {
          throw new Error("Not a CSV file");
        }
        const draftId = uuid.v4();
        const next = { draftId, fileName: selected.name, mimeType: selected.mimeType, mapping: {} };
        if (selected.file.size > csvFileBytes) throw new Error("CSV bytes exceeded");
        setPreview(undefined);
        setReview(undefined);
        setDecisions({});
        setFile(undefined);
        changeStep("file");
        ownership.current = { draftId, keep: false };
        await latest.current.modifyCsvDraft("start", draftId, signal);
        try {
          await uploadCsvStream(selected.file.readableStream(), csvFileBytes, signal, (position, bytes) =>
            latest.current.uploadCsvChunk(draftId, "file", position, bytes, signal));
          setFile(next);
          await loadPreview(next, signal);
        } catch (error) {
          if (!signal.aborted) await latest.current.modifyCsvDraft("discard", draftId).catch(() => {});
          setFile(undefined);
          throw error;
        }
      } finally { try { selected.release(); } catch { /* The next private-file sweep can retry cleanup. */ } }
    });
  // The flow reads the current account through the session ref after the provider returns.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    screenActive.current = true;
    if (scope.ready && pick === "yes" && !initial.current && !latest.current.pendingImport) {
      initial.current = true;
      chooseFile();
    }
    return () => { screenActive.current = false; };
  }, [scope.ready, pick, chooseFile]);

  useEffect(() => () => {
    task.current?.abort();
    const { draftId, keep } = ownership.current;
    if (draftId && !keep && latest.current.ready) void latest.current.modifyCsvDraft("discard", draftId).catch(() => {});
  }, [scope.cache]);

  function refresh(mapping: CsvMapping) {
    if (!file) return;
    const next = { ...file, mapping };
    setFile(next);
    setPreview(undefined);
    setReview(undefined);
    setDecisions({});
    changeStep("file");
    void work((signal) => loadPreview(next, signal));
  }

  function mapColumn(field: CsvField) {
    if (!preview || !file) return;
    picker.open({ title: `${labels[field]} column`, selected: String(preview.appliedColumnMapping[field] ?? ""),
      options: preview.detectedColumns.map((column) => ({ id: String(column.index), label: column.header || `Column ${column.index + 1}` })),
      ordered: true, choose: (column) => refresh({ ...file.mapping, [field]: Number(column) }),
    });
  }

  function setDecision(decision: CsvDecision) {
    setDecisions((current) => ({ ...current, [decision.key]: decision }));
    setReview(undefined);
  }

  function reviewInput() {
    return file && preview && { ...file, previewAt: preview.previewAt, previewToken: preview.previewToken };
  }

  function reviewFile() {
    const input = reviewInput();
    if (!input || !preview || Object.keys(decisions).length !== preview.categoriesToResolve.length) return;
    void work(async (signal) => {
      await latest.current.modifyCsvDraft("clear_decisions", input.draftId, signal);
      const bytes = new TextEncoder().encode(JSON.stringify(Object.values(decisions)));
      if (bytes.length > 8 * csvChunkBytes) throw new Error("CSV bytes exceeded");
      for (let offset = 0; offset < bytes.length; offset += csvChunkBytes) {
        await latest.current.uploadCsvChunk(input.draftId, "decisions", offset / csvChunkBytes,
          bytes.subarray(offset, offset + csvChunkBytes), signal);
      }
      const data = await latest.current.reviewCsv(input, signal);
      if (signal.aborted) return;
      setReview(data);
      changeStep("review");
    });
  }

  function confirm() {
    const input = reviewInput();
    if (!input || !review) return;
    void work(async () => {
      ownership.current.keep = true;
      const result = await latest.current.confirmCsv({ ...input, reviewToken: review.reviewToken }, uuid.v4());
      if (result.status === "storage" || result.status === "busy" || result.status === "unavailable") {
        ownership.current.keep = Boolean(latest.current.pendingImport);
        setMessage(result.status === "storage" ? "Could not save the import recovery key on this device. No confirmation was sent."
          : "Finish your other pending save before confirming this import.");
      } else if (result.status === "uncertain") {
        setMessage(result.code === "STALE_RECORD" ? "The review changed. Check this import before starting another."
          : "Could not confirm the result. Check this import before trying again.");
      }
    });
  }

  function reconcile() {
    const marker = latest.current.pendingImport;
    if (!marker) return;
    void work(async () => {
      const result = await latest.current.reconcileCsv(marker.key);
      if (result.status !== "recorded" && result.status !== "closed") {
        setMessage("Could not check the import. Keep this recovery step and try again when you’re connected.");
      }
    });
  }

  function done(month?: string) {
    void work(async () => {
      await latest.current.finishCsv();
      router.back();
      if (month) {
        historyDrillRef.current = { month };
        router.navigate("/transactions");
      }
    });
  }

  const goBack = () => {
    if (task.current && ownership.current.keep) return;
    if (!scope.pendingImport && !busy && step === "review") changeStep("classification");
    else if (!scope.pendingImport && !busy && step === "classification") changeStep("preview");
    else { task.current?.abort(); router.back(); }
  };
  const backRef = useRef(goBack);
  useLayoutEffect(() => { backRef.current = goBack; });
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { backRef.current(); return true; });
    return () => subscription.remove();
  }, []));

  const result = scope.importOutcome;
  const unresolved = scope.pendingImport;
  const resultAnnouncement = result?.status === "recorded" ? `${result.importedCount} ${result.importedCount === 1 ? "transaction" : "transactions"} imported, ${result.skippedDuplicateCount} skipped, ${classificationCounts(result.createdCategoryCount, result.createdSubcategoryCount)} created.`
    : result?.status === "closed" ? "Import closed. No transactions were recorded." : undefined;
  const stepPage = step === "preview" ? 0 : page;
  useEffect(() => {
    const tick = requestAnimationFrame(() => content.current?.scrollTo({ y: 0, animated: false }));
    return () => cancelAnimationFrame(tick);
  }, [step, stepPage, message, result, unresolved]);
  useEffect(() => {
    if (scope.ready && Platform.OS === "ios" && resultAnnouncement) {
      AccessibilityInfo.announceForAccessibilityWithOptions(resultAnnouncement, { queue: true });
    }
  }, [resultAnnouncement, scope.ready]);
  const previewRows = preview?.rows.filter((row) => rowsFilter === "All" || row.status === "invalid") ?? [];
  const reviewNames = review ? [...review.categories.map(({ name, type }) => `${name} · ${type === "EXPENSE" ? "Expense" : "Income"}`),
    ...review.subcategories.map(({ categoryName, name }) => `${categoryName} / ${name}`)] : [];

  return <DetailFrame title="CSV import" close={goBack} closeLabel={step === "classification" || step === "review" ? "Back" : "Close"}
    closeDisabled={busy && (Boolean(unresolved) || step === "review")} contentRef={content} keyboardForm>
    {!scope.ready ? <Feedback text="Refresh the account before working with CSV files." /> : <>
      {!!message && <Feedback text={message} />}
      {busy && <Feedback text={unresolved ? "Checking import…" : "Preparing CSV review…"} busy />}
      {result?.status === "recorded" ? <Card title={result.importedCount ? "Import complete" : "No transactions added"}>
        <View accessibilityLiveRegion="polite" accessible accessibilityLabel={resultAnnouncement} style={{ gap: 6 }}>
          <StatusLine tone="success" text={`${result.importedCount} imported`} />
          <Copy>{result.skippedDuplicateCount} skipped as duplicates</Copy>
          <Copy>{classificationCounts(result.createdCategoryCount, result.createdSubcategoryCount)} created</Copy>
        </View>
        {result.importedMonth && <Action label={`View transactions · ${formatPeriod(result.importedMonth)}`} kind="primary" disabled={busy}
          onPress={() => done(result.importedMonth ?? undefined)} />}
        <Action label="Done" disabled={busy} onPress={() => done()} />
      </Card> : result?.status === "closed" ? <Card title="Import closed">
        <Copy accessibilityLiveRegion="polite">This confirmation did not record an import. You can start a new import from Settings.</Copy>
        <Action label="Done" kind="primary" disabled={busy} onPress={() => done()} />
      </Card> : unresolved ? <Card title="Check the last import">
        <Copy>CashContour will look for the recorded result or close the confirmation so it cannot be submitted later.</Copy>
        <Action label="Check import" kind="primary" disabled={busy} onPress={reconcile} />
      </Card> : step === "file" ? <Card title="1 of 4 · Select CSV">
        <Copy>Choose a comma-separated UTF-8 file with up to 10,000 rows.</Copy>
        <Action label={file ? "Replace CSV" : "Choose CSV"} disabled={busy} kind="primary" onPress={chooseFile} />
        {file && <Action label="Refresh preview" disabled={busy} onPress={() => refresh(file.mapping)} />}
      </Card> : step === "preview" && preview ? <>
        <Card title="2 of 4 · Columns and rows">
          <Copy selectable>{file?.fileName}</Copy>
          <Copy>{preview.summary.validRows} valid · {preview.summary.invalidRows} invalid</Copy>
          {preview.missingRequiredFields.length > 0 && <StatusLine tone="warning"
            text={`Map required columns: ${preview.missingRequiredFields.map((field) => labels[field]).join(", ")}.`} />}
          {csvFields.map((field) => <Action key={field} kind="selector" fieldLabel={labels[field]}
            label={preview.detectedColumns.find(({ index }) => index === preview.appliedColumnMapping[field])?.header || "Choose column"}
            disabled={busy} onPress={() => mapColumn(field)} />)}
          {file && Object.keys(file.mapping).length > 0 && <Action label="Reset column mapping" disabled={busy} onPress={() => refresh({})} />}
          <Action label="Continue to classifications" kind="primary" onPress={() => changeStep("classification")}
            disabled={busy || !preview.summary.validRows || preview.missingRequiredFields.length > 0} />
          <Action label="Replace CSV" disabled={busy} onPress={chooseFile} />
        </Card>
        <Card title="Preview rows">
          <Segments options={["All", "Invalid"]} value={rowsFilter} label="Preview rows" choose={(value) => { setRowsFilter(value); setPage(0); }} />
          <PageControls count={previewRows.length} page={page} setPage={setPage} />
          {!previewRows.length && <Feedback text="No rows match this view." />}
          {previewRows.slice(page * pageSize, (page + 1) * pageSize).map((row) => <Card key={row.rowNumber} title={`Row ${row.rowNumber}`} inset>
            <Copy selectable>{[row.raw.localDate, row.raw.type, row.raw.amount].filter(Boolean).join(" · ") || "Missing date, type or amount"}</Copy>
            <Copy selectable>{[row.resolvedCategoryName ?? row.raw.category, row.raw.subcategory].filter(Boolean).join(" / ") || "Missing category"}</Copy>
            {!!row.raw.source && <Copy variant="small" selectable>Source · {row.raw.source}</Copy>}
            {!!row.raw.note && <Copy variant="small" selectable>Note · {row.raw.note}</Copy>}
            {row.status === "needs_category_resolution" && <StatusLine tone="warning" text="Category decision required" />}
            {row.resolvedCategoryIsArchived && <StatusLine tone="warning" text="Archived category" />}
            {row.errors.map(({ field, message: error }, index) => <StatusLine key={field + index} tone="destructive"
              text={`${field === "row" ? "Row" : labels[field]} · ${error}`} />)}
          </Card>)}
        </Card>
      </> : step === "classification" && preview ? <Card title="3 of 4 · Classifications">
        <Copy>{preview.categoriesToResolve.length - Object.keys(decisions).length} category decisions remaining.</Copy>
        {preview.categoriesToResolve.length > 0 && <Action label="Use CSV names for remaining categories" disabled={busy} onPress={() => {
          setDecisions((current) => {
            const next = { ...current };
            for (const { key, sourceName, canCreateFromSource } of preview.categoriesToResolve) {
              if (!next[key] && canCreateFromSource) next[key] = { key, action: "create", createName: sourceName };
            }
            return next;
          });
        }} />}
        {preview.categoriesToResolve.slice(page * pageSize, (page + 1) * pageSize).map(({ key, type, sourceName, canCreateFromSource, rowNumbers }) => {
          const decision = decisions[key];
          return <Card key={key} title={sourceName} inset>
            <Copy variant="small">{type === "EXPENSE" ? "Expense" : "Income"} · {rowNumbers.length} {rowNumbers.length === 1 ? "row" : "rows"}</Copy>
            <Copy variant="small" tone="mutedForeground">{rowNumbers.length === 1 ? "CSV row" : "CSV rows"} {rowNumbers.slice(0, 5).join(", ")}{rowNumbers.length > 5 ? " and more" : ""}</Copy>
            <Action label="Map existing category" selected={decision?.action === "map"} disabled={busy} onPress={() => picker.open({
              title: "Map category", selected: decision?.action === "map" ? decision.categoryId : undefined,
              options: preview.categoryOptions.filter((option) => option.type === type).map((option) => ({ id: option.id,
                label: option.name, detail: option.isArchived ? "Archived" : undefined })),
              choose: (categoryId) => setDecision({ key, action: "map", categoryId }),
            })} />
            {decision?.action === "map" && <Copy>{preview.categoryOptions.find(({ id }) => id === decision.categoryId)?.name}</Copy>}
            <Action label="Create category" selected={decision?.action === "create"} disabled={busy}
              onPress={() => setDecision({ key, action: "create", createName: canCreateFromSource ? sourceName : "" })} />
            {decision?.action === "create" && <Field label="New category name" value={decision.createName} maxLength={50} editable={!busy}
              onChangeText={(createName) => setDecision({ key, action: "create", createName })} />}
          </Card>;
        })}
        <PageControls count={preview.categoriesToResolve.length} page={page} setPage={setPage} />
        {file && <Action label="Refresh preview" kind="text" disabled={busy} onPress={() => refresh(file.mapping)} />}
        <Action label="Review import" kind="primary" onPress={reviewFile} disabled={busy || Object.keys(decisions).length !== preview.categoriesToResolve.length ||
          Object.values(decisions).some((choice) => choice.action === "create" && !choice.createName.trim())} />
      </Card> : step === "review" && review ? <Card title="4 of 4 · Confirm">
        <Copy>{review.rowCount} reviewed · {preview?.summary.invalidRows ?? 0} invalid</Copy>
        <Copy>{classificationCounts(review.categories.length, review.subcategories.length)} to create</Copy>
        <Copy tone="mutedForeground">Confirm to add the eligible transactions and approve the classifications listed below.</Copy>
        {reviewNames.slice(page * pageSize, (page + 1) * pageSize).map((name, index) => <Copy key={index} selectable>{name}</Copy>)}
        <PageControls count={reviewNames.length} page={page} setPage={setPage} />
        <Action label="Confirm import" kind="primary" disabled={busy} onPress={confirm} />
      </Card> : null}
      {picker.sheet}
    </>}
  </DetailFrame>;
}
