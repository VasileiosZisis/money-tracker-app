import { useQuery } from "@tanstack/react-query";
import { uuid } from "expo";
import { router, usePreventRemove } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Alert, Keyboard, type ScrollView, type TextInput, type View } from "react-native";
import type { FinanceMutation, TransactionDetail } from "@/auth/account-api";
import { Action, Card, Copy, DetailFrame, Feedback, MoneyRow, Segments, usePicker } from "@/components/native-ui";
import { TransactionDatePicker } from "@/components/transaction-date-picker";
import { TransactionFields } from "@/components/transaction-fields";
import { emptyExpense, expenseErrorsAfterEdit, matchesHistoryView, prepareExpense, type ExpenseDraft, type ExpenseErrors } from "./expense-draft";
import { useFinance } from "./finance-context";
import { formatLocalDate, formatMoney, formatPeriod } from "./format";
import { FinancialSessionMessage } from "./read-states";
import { useShowSuccessNotice } from "./success-notice-provider";

const types = ["Expense", "Income"] as const;
const classificationFields = ["categoryId", "subcategoryId", "localDate"] as const;

function draftFromTransaction(record: TransactionDetail): ExpenseDraft {
  return {
    type: record.type, amount: record.amount, localDate: record.localDate, categoryId: record.category.id,
    subcategoryId: record.subcategory?.id ?? null, source: record.source ?? "", note: record.note ?? "",
  };
}

export function TransactionEntry({ record, origin }: { record?: TransactionDetail; origin?: string }) {
  const { scope, account, entryRecovery, historyViewRef } = useFinance();
  const showSuccess = useShowSuccessNotice();
  const [baseline, setBaseline] = useState(record);
  const [draft, setDraft] = useState(() => record ? draftFromTransaction(record) : scope.pendingExpense ? entryRecovery.read() ?? emptyExpense : emptyExpense);
  const [errors, setErrors] = useState<ExpenseErrors>({});
  const [notice, setNotice] = useState("");
  const [conflicted, setConflicted] = useState(false);
  const [latest, setLatest] = useState<TransactionDetail>();
  const [loadingLatest, setLoadingLatest] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);
  const sourceRef = useRef<ComponentRef<typeof TextInput>>(null);
  const noteRef = useRef<ComponentRef<typeof TextInput>>(null);
  const contentRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const classificationTop = useRef(0);
  const classificationControls = useRef<Partial<Record<typeof classificationFields[number], ComponentRef<typeof View> | null>>>({});
  const submitting = useRef(false);
  const picker = usePicker();
  const type = draft.type ?? "EXPENSE";
  const typeLabel = type === "INCOME" ? "Income" : "Expense";
  const categories = useQuery({
    queryKey: ["finance", "entry-categories", type, Boolean(baseline)],
    queryFn: ({ signal }) => scope.categories(type, signal, Boolean(baseline)),
    enabled: scope.ready, staleTime: 30_000,
  });
  const choices = categories.data?.filter((item) => item.type === type && (!item.isArchived || item.id === baseline?.category.id)) ?? [];
  const category = choices.find((item) => item.id === draft.categoryId);
  const subcategory = category?.subcategories.find((item) => item.id === draft.subcategoryId);
  const { input, errors: draftErrors } = prepareExpense(draft, account.localDate);
  const mutation: FinanceMutation | undefined = baseline
    ? { operation: "transaction.update", id: baseline.id, revision: baseline.revision, input } : undefined;
  const matchingRetry = mutation ? scope.canRetryMutation(mutation) : scope.canRetryExpense(input);
  const hasPending = Boolean(scope.pendingExpense || scope.pendingMutation);
  const dirty = baseline ? JSON.stringify(input) !== JSON.stringify(prepareExpense(draftFromTransaction(baseline), account.localDate).input)
    || Object.keys(draftErrors).length > 0
    : draft.amount !== "" || Boolean(draft.categoryId || draft.source || draft.note || draft.type === "INCOME" ||
        (draft.localDate && draft.localDate !== account.localDate));

  const disablePrevention = usePreventRemove(!leaving && (dirty || scope.savingWrite), ({ repeat }) => {
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    if (submitting.current) return;
    Alert.alert(hasPending ? "Close with a pending save?" : "Discard changes?",
      hasPending ? "The interrupted submission remains available for review." : "Your unsaved changes will be lost.", [
        { text: "Cancel", style: "cancel" },
        { text: hasPending ? "Close" : "Discard", style: "destructive", onPress: () => { setLeaving(true); repeat(); } },
      ]);
  });

  function change<K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) {
    if (key === "categoryId" && value === draft.categoryId) return;
    setDraft((current) => ({ ...current, [key]: value,
      ...(key === "type" ? { categoryId: "", subcategoryId: null } : key === "categoryId" ? { subcategoryId: null } : {}) }));
    setErrors((current) => expenseErrorsAfterEdit(current, key, value));
    if (!conflicted) setNotice("");
  }

  function close() {
    Keyboard.dismiss();
    if (submitting.current) return;
    if (router.canGoBack()) router.back();
    else router.replace("/dashboard");
  }

  async function reviewLatest() {
    if (!baseline || loadingLatest) return;
    setLoadingLatest(true);
    try {
      setLatest(await scope.transactionDetail(baseline.id));
    } catch {
      setNotice("Couldn’t load the latest transaction. It may have been deleted. Your draft is still here.");
    } finally {
      setLoadingLatest(false);
    }
  }

  function reviewPending() {
    setLeaving(true);
    disablePrevention();
    Keyboard.dismiss();
    router.dismissAll();
    router.navigate("/transactions");
  }

  function showFieldErrors(fieldErrors: ExpenseErrors) {
    setErrors(fieldErrors);
    if (fieldErrors.amount) {
      requestAnimationFrame(() => amountRef.current?.focus());
      return;
    }
    const field = classificationFields.find((key) => fieldErrors[key]);
    if (!field) {
      const input = fieldErrors.source ? sourceRef : fieldErrors.note ? noteRef : undefined;
      if (input) requestAnimationFrame(() => input.current?.focus());
      return;
    }
    contentRef.current?.scrollTo({ y: Math.max(0, classificationTop.current - 12) });
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      const control = classificationControls.current[field];
      if (enabled && control) AccessibilityInfo.sendAccessibilityEvent(control, "focus");
    });
  }

  async function submit() {
    if (submitting.current || conflicted || (hasPending && !matchingRetry)) return;
    const submissionErrors = { ...draftErrors };
    if (!matchingRetry && draft.categoryId && !category) submissionErrors.categoryId = `Choose an available ${typeLabel.toLowerCase()} category.`;
    if (!matchingRetry && category && draft.subcategoryId && !subcategory) submissionErrors.subcategoryId = "Choose a subcategory within this category.";
    showFieldErrors(submissionErrors);
    if (Object.keys(submissionErrors).length) {
      setNotice("Check the highlighted fields.");
      return;
    }
    Keyboard.dismiss();
    const submittedDraft = { ...draft, localDate: input.localDate };
    setDraft(submittedDraft);
    setNotice("");
    submitting.current = true;
    try {
      const result = await (mutation ? scope.saveMutation(mutation, () => uuid.v4()) : scope.saveExpense(input, () => uuid.v4()));
      if (result.status === "saved") {
        entryRecovery.write();
        setLeaving(true);
        disablePrevention();
        const message = baseline ? "Transaction updated." : `${typeLabel} saved for ${formatLocalDate(input.localDate)}.`;
        showSuccess((origin === "Transactions" || record) && historyViewRef.current && !matchesHistoryView(input, historyViewRef.current)
          ? `${message} It falls outside the current month or filters.` : message);
        if (router.canGoBack()) router.back();
        else router.replace("/dashboard");
      } else if (result.status === "rejected") {
        showFieldErrors(result.error.fieldErrors ?? {});
        if (result.error.code === "STALE_RECORD") {
          setConflicted(true);
          setLatest(undefined);
          setNotice("This transaction changed. Review the latest saved version before using your draft.");
        } else if (result.error.code === "RECORD_NOT_FOUND") {
          setConflicted(true);
          setLatest(undefined);
          setNotice("This transaction was deleted. Your draft is still here.");
        } else {
          if (result.error.fieldErrors?.categoryId || result.error.fieldErrors?.subcategoryId) void categories.refetch();
          setNotice(result.error.retryAfterSeconds ? `Try again in ${result.error.retryAfterSeconds} seconds.`
            : Object.keys(result.error.fieldErrors ?? {}).length ? "Check the highlighted fields." : "The transaction wasn’t saved. Try again.");
        }
      } else if (result.status === "uncertain") {
        if (!baseline) entryRecovery.write(submittedDraft);
        setNotice("We couldn’t confirm the save. Retry this exact submission or review the pending write.");
      } else if (result.status === "reconcile") {
        setNotice("Review the pending write before starting a replacement.");
      } else if (result.status === "storage" || result.status === "unavailable") {
        setNotice(result.status === "storage" ? "Secure storage is unavailable. Try saving again." : "Reconnect and try again.");
      }
    } catch {
      // The session ended and this form is leaving its account scope.
    } finally {
      submitting.current = false;
    }
  }

  const readyToSave = scope.ready && !conflicted && (!hasPending || matchingRetry) && (!baseline || dirty);
  const action = scope.savingWrite ? "Saving…" : matchingRetry ? "Retry save" : baseline ? "Save changes" : `Save ${typeLabel.toLowerCase()}`;
  return <DetailFrame title={baseline ? "Edit Transaction" : "Add Transaction"} close={close} closeLabel="Close" contentRef={contentRef} keyboardForm
    footer={scope.ready && <Action label={action} onPress={() => void submit()} disabled={!readyToSave || scope.savingWrite || (!category && !matchingRetry)}
      kind="primary" />}>
    {!scope.ready ? <FinancialSessionMessage /> : <>
      {baseline?.planned.length ? <Copy>{typeLabel} · Associated with a planned occurrence</Copy>
        : <Segments options={types} label="Financial type" value={typeLabel} choose={(value) => {
        if (!scope.savingWrite && value !== typeLabel) change("type", value === "Income" ? "INCOME" : "EXPENSE");
      }} />}
      {!!errors.type && <Copy accessibilityLiveRegion="polite">{errors.type}</Copy>}
      {!!notice && <Copy accessibilityLiveRegion="polite">{notice}</Copy>}
      {hasPending && !scope.savingWrite && <Card title="Pending transaction">
        <Copy>{matchingRetry ? "You can retry this exact transaction safely." : scope.pendingExpense
          ? `Review ${formatPeriod(scope.pendingExpense.month)} in Transactions before submitting a replacement.`
          : "Review the interrupted submission before starting another."}</Copy>
        <Action label="Review transaction history" onPress={reviewPending} />
      </Card>}
      {conflicted && <Card title="Review transaction changes">
        <Action label={loadingLatest ? "Loading latest version…" : "Load latest version"} disabled={loadingLatest} onPress={() => void reviewLatest()} />
        {latest && <>
          <MoneyRow title={latest.category.name}
            amount={latest.type === "INCOME" ? "+" + formatMoney(latest.amount, account.currency) : formatMoney("-" + latest.amount, account.currency)}
            tone={latest.type === "INCOME" ? "success" : "destructive"}
            subtitle={`${latest.type === "INCOME" ? "Income" : "Expense"} · ${formatLocalDate(latest.localDate)}`} />
          {latest.subcategory && <Copy>{latest.subcategory.name}</Copy>}
          {latest.source && <Copy>{latest.source}</Copy>}
          {latest.note && <Copy>{latest.note}</Copy>}
          <Action label="Keep draft and use this version" onPress={() => {
            const typeFixed = latest.planned.length > 0 && type !== latest.type;
            if (typeFixed) {
              setDraft((current) => ({ ...current, type: latest.type, categoryId: latest.category.id,
                subcategoryId: latest.subcategory?.id ?? null }));
            }
            setBaseline(latest);
            setLatest(undefined);
            setConflicted(false);
            setErrors({});
            setNotice(typeFixed
              ? "The latest transaction is associated with a planned occurrence. Its saved type and classification have been restored. Review the rest of your draft before saving."
              : "Review your draft before saving.");
          }} />
        </>}
      </Card>}
      {categories.isPending && <Feedback text={`Loading ${typeLabel.toLowerCase()} categories…`} busy />}
      {categories.isError && <Feedback text="Couldn’t load categories." retry={() => void categories.refetch()} />}
      {categories.isSuccess && !choices.length && !matchingRetry && <Feedback text={`Create or restore an ${typeLabel.toLowerCase()} category to continue.`} />}
      <TransactionFields currency={account.currency} amountRef={amountRef} sourceRef={sourceRef} noteRef={noteRef}
        autoFocus={!baseline && !hasPending && !draft.amount}
        onClassificationLayout={({ nativeEvent }) => { classificationTop.current = nativeEvent.layout.y; }}
        classificationRef={(field, view) => { classificationControls.current[field] = view; }}
        amount={draft.amount} date={`${input.localDate === account.localDate ? "Today · " : ""}${formatLocalDate(input.localDate)}`}
        source={draft.source} note={draft.note} disabled={scope.savingWrite}
        update={(key, value) => change(key === "date" ? "localDate" : key, value)}
        category={category?.name ?? "Choose category"} subcategory={subcategory?.name ?? "None"}
        canChooseCategory={!!choices.length} canChooseSubcategory={!!category?.subcategories.length}
        chooseCategory={() => picker.open({ title: `${typeLabel} category`, options: choices.map(({ id, name, isArchived }) => ({
          id, label: name, detail: isArchived ? "Archived" : undefined,
        })), selected: draft.categoryId, choose: (value) => change("categoryId", value) })}
        chooseSubcategory={() => picker.open({ title: "Subcategory", options: [{ id: "", label: "None" },
          ...(category?.subcategories ?? []).map(({ id, name }) => ({ id, label: name }))],
          selected: draft.subcategoryId ?? "", choose: (value) => change("subcategoryId", value || null) })}
        chooseDate={() => { Keyboard.dismiss(); setDateOpen(true); }}
        errors={{ amount: errors.amount, date: errors.localDate, category: errors.categoryId,
          subcategory: errors.subcategoryId, source: errors.source, note: errors.note }} />
      <Action label="Manage categories" kind="text" disabled={scope.savingWrite} onPress={() => {
        Keyboard.dismiss(); router.push({ pathname: "/manage-categories", params: { type } });
      }} />
      {picker.sheet}
      {dateOpen && <TransactionDatePicker date={input.localDate} today={account.localDate} close={() => setDateOpen(false)}
        choose={(value) => { change("localDate", value); setDateOpen(false); }} />}
    </>}
  </DetailFrame>;
}
