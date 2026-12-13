import { uuid } from "expo";
import { router, useLocalSearchParams, usePreventRemove } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Alert, Keyboard, View, type ScrollView, type TextInput } from "react-native";
import type { FinanceMutation, FinanceMutationOperation } from "@/auth/account-api";
import type { Adjustment, AdjustmentInput } from "@/auth/dashboard-contract";
import { Action, Card, Copy, DetailFrame, Feedback, Field, Metric } from "@/components/native-ui";
import { useBalanceAdjustments } from "@/finance/adjustments-query";
import { useFinance } from "@/finance/finance-context";
import { adjacentMonth, formatMoney, formatPeriod } from "@/finance/format";
import { PendingMutationNotice } from "@/finance/pending-mutation-notice";
import { FinancialSessionMessage } from "@/finance/read-states";

type FieldErrors = Partial<Record<keyof AdjustmentInput, string>>;
const fieldOrder = ["amount", "effectiveMonth", "note"] as const;
const amountShape = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;
const monthShape = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;

function normalizedAmount(value: string) {
  if (!amountShape.test(value)) return value;
  const [whole, fraction = ""] = value.split(".");
  return whole + "." + fraction.padEnd(2, "0");
}

function closeEditor() {
  Keyboard.dismiss();
  if (router.canGoBack()) router.back();
  else router.replace("/balance-adjustments");
}

export default function BalanceAdjustmentEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { scope } = useFinance();
  const query = useBalanceAdjustments();
  const record = query.data?.items.find((row) => row.id === id);
  if (!id) return <Editor />;
  // Keep the editor mounted while a refresh removes an edited record.
  if (query.data) return <Editor key={id} id={id} record={record} />;
  return <DetailFrame title="Edit adjustment" close={closeEditor} closeLabel="Close">
    {!scope.ready ? <FinancialSessionMessage /> : query.isPending ? <Feedback text="Loading adjustment…" busy />
      : <Feedback text="Couldn’t load the adjustment." retry={() => void query.refetch()} />}
  </DetailFrame>;
}

function Editor({ id, record }: { id?: string; record?: Adjustment }) {
  const { scope, account, showExpenseNotice } = useFinance();
  const query = useBalanceAdjustments();
  const latestCompletedMonth = adjacentMonth(account.currentMonth, -1);
  const [baseline, setBaseline] = useState(record);
  const [amount, setAmount] = useState(record?.amount ?? "");
  const [month, setMonth] = useState(record?.effectiveMonth ?? latestCompletedMonth);
  const [note, setNote] = useState(record?.note ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<Adjustment | null>();
  const [checking, setChecking] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const submitting = useRef(false);
  const content = useRef<ComponentRef<typeof ScrollView>>(null);
  const formTop = useRef(0);
  const fieldPositions = useRef<Partial<Record<keyof AdjustmentInput, number>>>({});
  const fields = useRef<Partial<Record<keyof AdjustmentInput, ComponentRef<typeof TextInput> | null>>>({});
  const input = { amount: normalizedAmount(amount.trim()), effectiveMonth: month, note: note.trim() };
  const dirty = baseline ? input.amount !== baseline.amount || month !== baseline.effectiveMonth || input.note !== (baseline.note ?? "")
    : Boolean(amount || note || month !== latestCompletedMonth);
  const edit: FinanceMutation = baseline
    ? { operation: "adjustment.update", id: baseline.id, revision: baseline.revision, input }
    : { operation: "adjustment.create", input };
  const deletion: FinanceMutation | undefined = baseline
    ? { operation: "adjustment.delete", id: baseline.id, revision: baseline.revision } : undefined;
  const pending = Boolean(scope.pendingExpense || scope.pendingMutation);
  const retryEdit = scope.canRetryMutation(edit);
  const retryDelete = !!deletion && scope.canRetryMutation(deletion);
  const blocked = Boolean(conflict || recorded || (id && !baseline));
  useEffect(() => {
    const first = fieldOrder.find((field) => errors[field]);
    if (!first || !scope.ready || scope.savingWrite) return;
    const frame = requestAnimationFrame(() => {
      content.current?.scrollTo({ y: Math.max(0, formTop.current + (fieldPositions.current[first] ?? 0) - 12) });
      fields.current[first]?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [errors, scope.ready, scope.savingWrite]);
  const disablePrevention = usePreventRemove(!leaving && (dirty || scope.savingWrite), ({ repeat }) => {
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    if (submitting.current || scope.savingWrite) return;
    Alert.alert("Discard changes?", "An interrupted submission can still be checked in Balance adjustments.", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => { setLeaving(true); repeat(); } },
    ]);
  });

  function finish(text: string) {
    setLeaving(true);
    disablePrevention();
    showExpenseNotice(text);
    closeEditor();
  }

  function handleRecorded(operation: FinanceMutationOperation, recordedId: string) {
    if (operation === "adjustment.create" && !baseline) {
      if (retryEdit) finish("Balance adjustment added.");
      else setRecorded(true);
    } else if (recordedId === baseline?.id) {
      if (operation === "adjustment.delete") finish("Balance adjustment deleted.");
      if (operation === "adjustment.update") {
        if (retryEdit) finish("Balance adjustment updated.");
        else markConflict("The previous change saved. Review the current adjustment before applying your draft.");
      }
    }
  }

  function markConflict(text: string) {
    setConflict(true);
    setLatest(undefined);
    setMessage(text);
  }

  async function reviewLatest() {
    setChecking(true);
    try {
      const current = await query.refetch();
      if (!current.isSuccess) setMessage("Couldn’t refresh the current adjustment. Try again.");
      else setLatest(current.data.items.find((row) => row.id === id) ?? null);
    } finally {
      setChecking(false);
    }
  }

  async function send(command: FinanceMutation, success: string) {
    if (submitting.current || blocked || (pending && !scope.canRetryMutation(command))) return;
    submitting.current = true;
    Keyboard.dismiss();
    setMessage("");
    setErrors({});
    try {
      const result = await scope.saveMutation(command, () => uuid.v4());
      if (result.status === "saved") finish(success);
      else if (result.status === "rejected") {
        if (result.error.code === "STALE_RECORD") markConflict("This adjustment changed. Review the current values before resubmitting your draft.");
        else if (result.error.code === "RECORD_NOT_FOUND") markConflict("This adjustment is no longer available.");
        else if (result.error.fieldErrors && fieldOrder.some((field) => result.error.fieldErrors?.[field])) setErrors(result.error.fieldErrors);
        else setMessage("The adjustment wasn’t saved. Try again.");
      } else if (result.status === "uncertain" || result.status === "reconcile") {
        setMessage("The result is unconfirmed. Verify the previous change or retry the exact same submission.");
      } else if (result.status === "storage") {
        setMessage("Couldn’t prepare safe recovery on this device. Try again.");
      } else setMessage("The adjustment wasn’t submitted. Try again.");
    } catch {
      // The session changed while this editor was open.
    } finally {
      submitting.current = false;
    }
  }

  function save() {
    const invalid: FieldErrors = {};
    if (!amountShape.test(amount.trim()) || input.amount === "0.00") {
      invalid.amount = "Enter a positive amount with up to 12 integer digits and 2 decimals.";
    }
    if (!monthShape.test(month) || month >= account.currentMonth) invalid.effectiveMonth = "Enter a completed month in YYYY-MM format.";
    if (note.length > 500) invalid.note = "Note must be 500 characters or fewer.";
    if (Object.keys(invalid).length) setErrors(invalid);
    else void send(edit, baseline ? "Balance adjustment updated." : "Balance adjustment added.");
  }

  function confirmDelete() {
    if (!deletion) return;
    Alert.alert("Delete balance adjustment?", "This removes the amount from Total Balance.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void send(deletion, "Balance adjustment deleted.") },
    ]);
  }

  if (!scope.ready) return <DetailFrame title={id ? "Edit adjustment" : "Add adjustment"} close={closeEditor} closeLabel="Close">
    <FinancialSessionMessage />
  </DetailFrame>;
  return <DetailFrame title={id ? "Edit adjustment" : "Add adjustment"} close={closeEditor} closeLabel="Close"
    contentRef={content} avoidAndroidKeyboard
    footer={!blocked && <Action label={scope.savingWrite ? "Saving…" : retryEdit ? "Retry same save" : id ? "Save changes" : "Save adjustment"}
      kind="primary" disabled={scope.savingWrite || (id ? !dirty : !amount) || (pending && !retryEdit)} onPress={save} />}>
    <Copy>Enter a positive amount for a completed month. This changes Total Balance only.</Copy>
    <PendingMutationNotice onRecorded={handleRecorded} />
    {!!message && <Copy accessibilityLiveRegion="polite" tone="destructive">{message}</Copy>}
    {recorded && <Feedback text="The previous addition was recorded. Close this editor to review your adjustments." />}
    {id && !baseline && <Feedback text="This adjustment is no longer available." />}
    {(!id || baseline) && !recorded && <View onLayout={({ nativeEvent }) => { formTop.current = nativeEvent.layout.y; }}><Card>
      <View onLayout={({ nativeEvent }) => { fieldPositions.current.amount = nativeEvent.layout.y; }}>
        <Field label="Amount" amount currency={account.currency} keyboardType="decimal-pad" value={amount} placeholder="0.00"
          inputRef={(input) => { fields.current.amount = input; }} editable={!scope.savingWrite} maxLength={15}
          error={errors.amount} errorPosition="before" onChangeText={(text) => setAmount(text.replace(",", "."))} />
      </View>
      <View onLayout={({ nativeEvent }) => { fieldPositions.current.effectiveMonth = nativeEvent.layout.y; }}>
        <Field label="Effective month (YYYY-MM)" value={month} onChangeText={setMonth} maxLength={7}
          inputRef={(input) => { fields.current.effectiveMonth = input; }} errorPosition="before"
          autoCapitalize="none" autoCorrect={false} editable={!scope.savingWrite} error={errors.effectiveMonth} />
      </View>
      <Copy variant="small" tone="mutedForeground">Latest completed month is {formatPeriod(latestCompletedMonth)}.</Copy>
      <View onLayout={({ nativeEvent }) => { fieldPositions.current.note = nativeEvent.layout.y; }}>
        <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={500}
          inputRef={(input) => { fields.current.note = input; }} errorPosition="before"
          multiline editable={!scope.savingWrite} error={errors.note} />
      </View>
      {id && <Action label={retryDelete ? "Retry same deletion" : "Delete adjustment"} kind="danger" onPress={confirmDelete}
        disabled={scope.savingWrite || blocked || (pending && !retryDelete)} />}
    </Card></View>}
    {conflict && <Card title="Review current adjustment">
      {latest === undefined ? <Action label={checking ? "Refreshing…" : "Load current adjustment"} disabled={checking}
        onPress={() => void reviewLatest()} />
        : latest === null ? <Copy tone="mutedForeground">This adjustment has been removed.</Copy>
          : <>
            <Metric label={formatPeriod(latest.effectiveMonth)} value={formatMoney(latest.amount, account.currency)} />
            {latest.note && <Copy>{latest.note}</Copy>}
            <Action label="Use current revision and keep my draft" onPress={() => {
              setBaseline(latest);
              setConflict(false);
              setMessage("");
            }} />
          </>}
    </Card>}
  </DetailFrame>;
}
