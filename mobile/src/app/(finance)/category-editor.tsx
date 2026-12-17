import { useQuery } from "@tanstack/react-query";
import { uuid } from "expo";
import { router, useLocalSearchParams, usePreventRemove } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { Alert, Keyboard, View, type ScrollView, type TextInput } from "react-native";
import { AccountApiError, type CategoryDetail, type FinanceMutation, type FinanceMutationOperation, type TransactionType } from "@/auth/account-api";
import { Action, Card, Copy, DetailFrame, Feedback, Field, Segments } from "@/components/native-ui";
import { useFinance } from "@/finance/finance-context";
import { PendingMutationNotice } from "@/finance/pending-mutation-notice";
import { FinancialSessionMessage } from "@/finance/read-states";
import { useShowSuccessNotice } from "@/finance/success-notice-provider";

type SubcategoryDraft = { id: string; name: string; removed?: boolean; added?: boolean };
const types = ["Expense", "Income"] as const;

function changes(baseline: CategoryDetail | undefined, type: TransactionType, name: string, rows: SubcategoryDraft[]): FinanceMutation {
  const added = rows.filter((row) => row.added && !row.removed).map((row) => row.name.trim()).filter(Boolean);
  if (!baseline) return { operation: "category.create", input: { name, type, subcategoryNames: added } };
  const names = new Map(baseline.subcategories.map((row) => [row.id, row.name]));
  return {
    operation: "category.update", id: baseline.id, revision: baseline.revision,
    name: name === baseline.name ? undefined : name,
    renamed: rows.filter((row) => !row.added && !row.removed && row.name !== names.get(row.id)).map(({ id, name }) => ({ id, name })),
    added, removed: rows.filter((row) => !row.added && row.removed).map(({ id }) => id),
  };
}

function closeEditor() {
  if (router.canGoBack()) router.back();
  else router.replace("/categories");
}

export default function CategoryEditorScreen() {
  const { id, type } = useLocalSearchParams<{ id?: string; type?: string }>();
  const { scope } = useFinance();
  const query = useQuery({
    queryKey: ["finance", "category-detail", id],
    queryFn: ({ signal }) => scope.categoryDetail(id ?? "", signal),
    enabled: scope.ready && Boolean(id),
  });
  if (!id) return <CategoryEditor initialType={type === "INCOME" ? "INCOME" : "EXPENSE"} />;
  if (query.data) return <CategoryEditor key={query.data.id} record={query.data} initialType={query.data.type} />;
  const missing = query.error instanceof AccountApiError && query.error.code === "RECORD_NOT_FOUND";
  return <DetailFrame title="Edit category" close={closeEditor} closeLabel="Close">
    {!scope.ready ? <FinancialSessionMessage />
      : missing ? <Feedback text="This category is no longer available." />
      : query.isPending ? <Feedback text="Loading category…" busy />
      : <Feedback text="Couldn’t load the category." retry={() => void query.refetch()} />}
  </DetailFrame>;
}

function CategoryEditor({ record, initialType }: { record?: CategoryDetail; initialType: TransactionType }) {
  const { scope } = useFinance();
  const showSuccess = useShowSuccessNotice();
  const [baseline, setBaseline] = useState(record);
  const [type, setType] = useState(initialType);
  const [name, setName] = useState(record?.name ?? "");
  const [rows, setRows] = useState<SubcategoryDraft[]>(record?.subcategories ?? []);
  const [notice, setNotice] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [recordedCreation, setRecordedCreation] = useState(false);
  const [fieldError, setFieldError] = useState<{ field: string; message: string }>();
  const [leaving, setLeaving] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const [latest, setLatest] = useState<CategoryDetail>();
  const [loadingLatest, setLoadingLatest] = useState(false);
  const submitting = useRef(false);
  const newRow = useRef(0);
  const nameInput = useRef<ComponentRef<typeof TextInput>>(null);
  const rowInputs = useRef(new Map<string, ComponentRef<typeof TextInput>>());
  const contentRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const subcategoriesTop = useRef(0);
  const command = changes(baseline, type, name, rows);
  const lifecycleCommand: FinanceMutation | undefined = baseline ? {
    operation: "category.lifecycle", id: baseline.id, revision: baseline.revision, archived: !baseline.isArchived,
  } : undefined;
  const dirty = command.operation === "category.update"
    ? Boolean(command.name !== undefined || command.renamed.length || command.added.length || command.removed.length)
    : Boolean(name || type !== initialType || rows.some((row) => row.name));
  const pending = Boolean(scope.pendingExpense || scope.pendingMutation);
  const retrySave = scope.canRetryMutation(command);
  const retryLifecycle = Boolean(lifecycleCommand && scope.canRetryMutation(lifecycleCommand));
  const disablePrevention = usePreventRemove(!leaving && (dirty || scope.savingWrite), ({ repeat }) => {
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    if (submitting.current) return;
    Alert.alert("Discard changes?", "Any interrupted submission remains available for review.", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => { setLeaving(true); repeat(); } },
    ]);
  });

  function close() {
    Keyboard.dismiss();
    if (!submitting.current) closeEditor();
  }

  function reportFieldError(field: string, message: string) {
    setFieldError({ field, message });
    requestAnimationFrame(() => (field === "name" ? nameInput.current : rowInputs.current.get(field))?.focus());
  }

  function finishSave(message: string) {
    setLeaving(true);
    disablePrevention();
    showSuccess(message);
    closeEditor();
  }

  function onRecorded(operation: FinanceMutationOperation, id: string) {
    if (operation === "category.create" && !baseline) {
      if (retrySave) finishSave("Category added.");
      else setRecordedCreation(true);
    } else if (id === baseline?.id) {
      if (operation === "category.update" && retrySave) {
        finishSave("Category updated.");
      } else if (operation === "category.lifecycle" && retryLifecycle && !dirty) {
        finishSave(baseline.isArchived ? "Category restored." : "Category archived.");
      } else if (operation === "category.update" || operation === "category.lifecycle") {
        setLatest(undefined);
        setConflicted(true);
        setNotice("Review the current category before applying more changes.");
      }
    }
  }

  async function save(change: FinanceMutation, success: string) {
    if (submitting.current || conflicted || recordedCreation || (pending && !scope.canRetryMutation(change))) return;
    submitting.current = true;
    Keyboard.dismiss();
    setNotice("");
    setUnconfirmed(false);
    setFieldError(undefined);
    try {
      const result = await scope.saveMutation(change, () => uuid.v4());
      if (result.status === "saved") {
        finishSave(success);
      } else if (result.status === "rejected") {
        if (result.error.code === "STALE_RECORD") {
          setConflicted(true);
          setLatest(undefined);
          setNotice("The category changed. Review the current names and status before applying your draft.");
        } else if (result.error.code === "RECORD_NOT_FOUND") {
          setConflicted(true);
          setLatest(undefined);
          setNotice("The category is no longer available.");
        } else {
          const errors = result.error.fieldErrors ?? {};
          const subcategoryError = errors.subcategoryNames ?? errors.added ?? errors.renamed;
          if (errors.name) reportFieldError("name", errors.name);
          else if (subcategoryError) {
            setFieldError({ field: "subcategories", message: subcategoryError });
            contentRef.current?.scrollTo({ y: Math.max(0, subcategoriesTop.current - 12) });
          } else setNotice(Object.values(errors).find(Boolean) ??
            (result.error.status === 413 ? "Save fewer subcategory changes at once." : "The change wasn’t saved. Try again."));
        }
      } else if (result.status === "uncertain" || result.status === "reconcile") {
        setUnconfirmed(true);
      } else if (result.status === "storage" || result.status === "unavailable") {
        setNotice(result.status === "storage" ? "Secure storage is unavailable. Try again." : "Reconnect and try again.");
      }
    } catch {
      // The session ended and this form is leaving its account scope.
    } finally {
      submitting.current = false;
    }
  }

  function saveDetails() {
    if (!name.trim() || name.trim().length > 50) {
      reportFieldError("name", "Enter a category name of 1 to 50 characters.");
      return;
    }
    const invalid = rows.find((row) => !row.removed && (!row.name.trim() || row.name.trim().length > 50));
    if (invalid) {
      reportFieldError(invalid.id, "Enter a subcategory name of 1 to 50 characters.");
      return;
    }
    const execute = () => { void save(command, baseline ? "Category updated." : "Category added."); };
    if (command.operation === "category.update" && command.removed.length) {
      Alert.alert("Remove subcategories?",
        "Transactions and planned templates remain in their parent category. The removed subcategory assignments will be cleared.", [
          { text: "Cancel", style: "cancel" }, { text: "Save changes", style: "destructive", onPress: execute },
        ]);
    } else execute();
  }

  async function reviewLatest() {
    if (!baseline || loadingLatest) return;
    setLoadingLatest(true);
    try {
      setLatest(await scope.categoryDetail(baseline.id));
    } catch {
      setNotice("Couldn’t load the current category. Your draft is still here.");
    } finally {
      setLoadingLatest(false);
    }
  }

  function keepDraft() {
    if (!latest || command.operation !== "category.update") return;
    const edits = new Map(command.renamed.map((row) => [row.id, row.name]));
    const removals = new Set(command.removed);
    const retained = latest.subcategories.map((row) => ({
      id: row.id, name: edits.get(row.id) ?? row.name, removed: removals.has(row.id),
    }));
    setName(command.name ?? latest.name);
    setRows([...retained, ...rows.filter((row) => row.added)]);
    setBaseline(latest);
    setLatest(undefined);
    setConflicted(false);
    setNotice("Review your draft before saving. Subcategories removed by another edit can no longer be changed.");
  }

  if (!scope.ready) {
    return <DetailFrame title={baseline ? "Edit category" : "Add category"} close={close} closeLabel="Close">
      <FinancialSessionMessage />
    </DetailFrame>;
  }

  return <DetailFrame title={baseline ? "Edit category" : "Add category"} close={close} closeLabel="Close" contentRef={contentRef} keyboardForm
    footer={<Action kind="primary" label={scope.savingWrite ? "Saving…" : retrySave ? "Retry save" : baseline ? "Save changes" : "Save category"}
      disabled={!dirty || scope.savingWrite || conflicted || recordedCreation || (pending && !retrySave)} onPress={saveDetails} />}>
    <PendingMutationNotice onRecorded={onRecorded} />
    {!!notice && <Copy tone="destructive" accessibilityLiveRegion="polite">{notice}</Copy>}
    {pending && unconfirmed && <Copy tone="destructive" accessibilityLiveRegion="polite">
      We couldn’t verify the change. Retry the exact submission or verify the interrupted change.
    </Copy>}
    {recordedCreation && <Card title="Previous category added">
      <Copy>Review Categories before saving this draft as a separate category.</Copy>
      <Action label="Continue with a separate category" onPress={() => setRecordedCreation(false)} />
    </Card>}
    {conflicted && <Card title="Review category changes">
      <Action label={loadingLatest ? "Loading latest version…" : "Load latest version"} disabled={loadingLatest} onPress={() => void reviewLatest()} />
      {latest && <>
        <Copy>{latest.name} · {latest.isArchived ? "Archived" : "Active"}</Copy>
        {latest.subcategories.map((row) => <Copy key={row.id}>{row.name}</Copy>)}
        <Action label="Keep draft and use this version" onPress={keepDraft} />
      </>}
    </Card>}
    <Card title="Category">
      <Field label="Name" value={name} inputRef={nameInput} error={fieldError?.field === "name" ? fieldError.message : undefined}
        errorPosition="before"
        onChangeText={(text) => { setName(text); if (fieldError?.field === "name") setFieldError(undefined); }}
        maxLength={70} editable={!scope.savingWrite} />
      {baseline ? <Copy tone="mutedForeground">Type · {type === "INCOME" ? "Income" : "Expense"}</Copy>
        : <Segments options={types} value={type === "INCOME" ? "Income" : "Expense"} label="Financial type"
          choose={(value) => { if (!scope.savingWrite) setType(value === "Income" ? "INCOME" : "EXPENSE"); }} />}
    </Card>
    <View onLayout={({ nativeEvent }) => { subcategoriesTop.current = nativeEvent.layout.y; }}><Card title="Subcategories">
      {fieldError?.field === "subcategories" && <Copy tone="destructive" accessibilityLiveRegion="polite">{fieldError.message}</Copy>}
      {rows.map((row, index) => <View key={row.id} style={{ gap: 6 }}>
        {row.removed ? <Copy>{row.name || `Subcategory ${index + 1}`} · Removal staged</Copy>
          : <Field label={`Subcategory ${index + 1}`} value={row.name} maxLength={70} editable={!scope.savingWrite}
            error={fieldError?.field === row.id ? fieldError.message : undefined}
            errorPosition="before"
            inputRef={(view) => {
              if (view) rowInputs.current.set(row.id, view);
              else rowInputs.current.delete(row.id);
            }}
            onChangeText={(text) => {
              setRows((current) => current.map((item) => item.id === row.id ? { ...item, name: text } : item));
              if (fieldError?.field === row.id || fieldError?.field === "subcategories") setFieldError(undefined);
            }} />}
        <Action label={row.removed ? "Undo removal" : "Stage removal"} kind="text" disabled={scope.savingWrite}
          accessibilityLabel={`${row.removed ? "Undo removal of" : "Stage removal of"} ${row.name || `subcategory ${index + 1}`}`}
          onPress={() => {
            setRows((current) => current.map((item) => item.id === row.id ? { ...item, removed: !item.removed } : item));
            if (fieldError?.field === row.id) setFieldError(undefined);
          }} />
      </View>)}
      <Action kind="text" icon="add" label="Add subcategory"
        disabled={scope.savingWrite || (!baseline && rows.filter((row) => !row.removed).length >= 10)}
        onPress={() => { const id = `draft-${newRow.current++}`; setRows((current) => [...current, { id, name: "", added: true }]); }} />
    </Card></View>
    {baseline && lifecycleCommand && <Card title={baseline.isArchived ? "Restore category" : "Archive category"}>
      <Copy>{baseline.isArchived ? "Restoring makes this category available for new entry." : "Archiving hides this category from new entry and preserves historical classification."}</Copy>
      {dirty && <Copy variant="small" tone="mutedForeground">Save or discard your edits before changing this category’s status.</Copy>}
      <Action label={retryLifecycle ? "Retry status change" : baseline.isArchived ? "Restore category" : "Archive category"}
        kind={baseline.isArchived ? "secondary" : "danger"} disabled={dirty || scope.savingWrite || conflicted || (pending && !retryLifecycle)}
        onPress={() => {
          const label = baseline.isArchived ? "Restore category" : "Archive category";
          Alert.alert(label + "?", baseline.isArchived ? "The category will be available for new entry." : "Historical category assignments stay in place.", [
            { text: "Cancel", style: "cancel" },
            { text: label, style: baseline.isArchived ? "default" : "destructive",
              onPress: () => { void save(lifecycleCommand, baseline.isArchived ? "Category restored." : "Category archived."); } },
          ]);
        }} />
    </Card>}
  </DetailFrame>;
}
