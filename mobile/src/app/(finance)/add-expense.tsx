import { useQuery } from "@tanstack/react-query";
import { uuid } from "expo";
import { router, useLocalSearchParams, usePreventRemove } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Alert, Keyboard, Modal, View, TextInput } from "react-native";

import { Action, Card, Copy, DetailFrame, Feedback, Field, usePicker } from "@/components/native-ui";
import { TransactionFields } from "@/components/transaction-fields";
import { emptyExpense, prepareExpense, type ExpenseDraft, type ExpenseErrors } from "@/finance/expense-draft";
import { useFinance } from "@/finance/finance-context";
import { formatLocalDate, formatPeriod } from "@/finance/format";
import { FinancialSessionMessage } from "@/finance/read-states";

export default function AddExpenseScreen() {
  const { scope, account, entryRecovery, showExpenseNotice } = useFinance();
  const { origin } = useLocalSearchParams<{ origin?: string }>();
  const [draft, setDraft] = useState(() => scope.pendingExpense ? entryRecovery.read() ?? emptyExpense : emptyExpense);
  const [errors, setErrors] = useState<ExpenseErrors>({});
  const [notice, setNotice] = useState("");
  const [dateEntry, setDateEntry] = useState<string>();
  const [dateError, setDateError] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);
  const submitting = useRef(false);
  const picker = usePicker();
  const pending = scope.pendingExpense;
  const dirty = Object.keys(emptyExpense).some((key) => draft[key as keyof ExpenseDraft] !== emptyExpense[key as keyof ExpenseDraft])
    || Boolean(draft.localDate && draft.localDate !== account.localDate);

  const disablePrevention = usePreventRemove(!leaving && (dirty || scope.savingExpense), ({ repeat }) => {
    if (submitting.current || scope.savingExpense) return;
    Alert.alert(pending ? "Close with a pending save?" : "Discard changes?",
      pending ? "The interrupted expense stays available for review. Other edits will be discarded." : "Your unsaved changes will be lost.", [
        { text: "Cancel", style: "cancel" },
        { text: pending ? "Close" : "Discard", style: "destructive", onPress: () => { setLeaving(true); repeat(); } },
      ]);
  });

  const categories = useQuery({
    queryKey: ["finance", "entry-categories", "EXPENSE"],
    queryFn: ({ signal }) => scope.categories("EXPENSE", signal, false),
    enabled: scope.ready, staleTime: 30_000,
  });
  const choices = categories.data?.filter((item) => !item.isArchived && item.type === "EXPENSE") ?? [];
  const category = choices.find((item) => item.id === draft.categoryId);
  const subcategory = category?.subcategories.find((item) => item.id === draft.subcategoryId);
  const { input, errors: draftErrors } = prepareExpense(draft, account.localDate);
  const matchingRetry = !!pending && scope.canRetryExpense(input);
  const hasEntry = !!choices.length || matchingRetry;

  function change<K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value, ...(key === "categoryId" ? { subcategoryId: null } : {}) }));
    setErrors((current) => ({ ...current, [key]: undefined, ...(key === "categoryId" ? { subcategoryId: undefined } : {}) }));
    setNotice("");
  }

  function close() {
    Keyboard.dismiss();
    if (submitting.current) return;
    if (router.canGoBack()) router.back();
    else router.replace("/dashboard");
  }

  function reviewPending() {
    if (!pending || submitting.current) return;
    setLeaving(true);
    disablePrevention();
    Keyboard.dismiss();
    router.dismissAll();
    router.navigate("/transactions");
  }

  async function submit() {
    if (submitting.current) return;
    const submissionErrors = { ...draftErrors };
    if (!matchingRetry && !category && draft.categoryId) submissionErrors.categoryId = "Choose an active expense category.";
    if (!matchingRetry && category && draft.subcategoryId && !subcategory) {
      submissionErrors.subcategoryId = "Choose a subcategory within this category.";
    }
    setErrors(submissionErrors);
    if (Object.keys(submissionErrors).length) {
      if (submissionErrors.amount) amountRef.current?.focus();
      setNotice("Check the highlighted fields.");
      return;
    }
    Keyboard.dismiss();
    const submittedDraft = { ...draft, localDate: input.localDate };
    setDraft(submittedDraft);
    setNotice("");
    submitting.current = true;
    try {
      const result = await scope.saveExpense(input, () => uuid.v4());
      if (result.status === "saved") {
        entryRecovery.write();
        setLeaving(true);
        disablePrevention();
        const message = `Expense saved for ${formatLocalDate(input.localDate)}.`;
        showExpenseNotice(origin === "Transactions" ? `${message} Check the month and filters if it’s outside this view.` : message);
        AccessibilityInfo.announceForAccessibility("Expense saved.");
        if (router.canGoBack()) router.back();
        else router.replace("/dashboard");
      } else if (result.status === "rejected") {
        setErrors(result.error.fieldErrors ?? {});
        setNotice(result.error.retryAfterSeconds ? `Try again in ${result.error.retryAfterSeconds} seconds.`
          : Object.keys(result.error.fieldErrors ?? {}).length ? "Check the highlighted fields." : "The expense wasn’t saved. Try again.");
      } else if (result.status === "uncertain") {
        entryRecovery.write(submittedDraft);
        setNotice("We couldn’t confirm the save. Retry this same expense or check transaction history.");
      } else if (result.status === "reconcile") {
        setNotice("Check transaction history before starting a replacement.");
      } else if (result.status === "storage" || result.status === "unavailable") {
        setNotice(result.status === "storage" ? "Secure storage is unavailable. Try saving again." : "Reconnect and try again.");
      }
    } catch {
      // The session changed while saving. The old draft leaves with its scope.
    } finally {
      submitting.current = false;
    }
  }

  return <DetailFrame title="Add Transaction" close={close} closeLabel="Close"
    footer={scope.ready && hasEntry && <Action label={scope.savingExpense ? "Saving…" : matchingRetry ? "Retry save" : "Save expense"}
      onPress={() => void submit()} disabled={scope.savingExpense || (!!pending && !matchingRetry)} kind="primary" />}>
    {!scope.ready ? <FinancialSessionMessage /> : <>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Action label="Expense" onPress={() => amountRef.current?.focus()} selected /></View>
        <View style={{ flex: 1 }}><Action label="Income" onPress={() => undefined} disabled /></View>
      </View>
      <Copy variant="small" tone="mutedForeground">Income entry is available in the web app.</Copy>
      {!!notice && <Copy accessibilityLiveRegion="polite">{notice}</Copy>}
      {pending && !scope.savingExpense && <Card title="Pending expense">
        <Copy>{matchingRetry ? "You can retry this exact expense safely." : `Check ${formatPeriod(pending.month)} in Transactions before saving a replacement.`}</Copy>
        <Action label="Review transaction history" onPress={reviewPending} />
      </Card>}
      {categories.isPending && <Feedback text="Loading expense categories…" busy />}
      {categories.isError && <Feedback text="Couldn’t load expense categories." retry={() => void categories.refetch()} />}
      {categories.isSuccess && !hasEntry && <Feedback text="Create or restore an expense category on the web to add an expense." />}
      {hasEntry && <TransactionFields currency={account.currency} amountRef={amountRef} autoFocus={!pending && !draft.amount}
        amount={draft.amount} date={`${(draft.localDate ?? account.localDate) === account.localDate ? "Today · " : ""}${formatLocalDate(draft.localDate ?? account.localDate)}`}
        source={draft.source} note={draft.note} disabled={scope.savingExpense}
        update={(key, value) => change(key === "date" ? "localDate" : key, value)}
        category={category?.name ?? (draft.categoryId ? "Selected category" : "Choose category")} subcategory={subcategory?.name ?? "None"}
        canChooseCategory={!!choices.length} canChooseSubcategory={!!category?.subcategories.length}
        chooseCategory={() => picker.open({ title: "Expense category", options: choices.map(({ id, name }) => ({ id, label: name })),
          selected: draft.categoryId, choose: (value) => change("categoryId", value) })}
        chooseSubcategory={() => picker.open({ title: "Subcategory", options: [{ id: "", label: "None" },
          ...(category?.subcategories ?? []).map(({ id, name }) => ({ id, label: name }))],
          selected: draft.subcategoryId ?? "", choose: (value) => change("subcategoryId", value || null) })}
        chooseDate={() => { Keyboard.dismiss(); setDateError(undefined); setDateEntry(draft.localDate ?? account.localDate); }}
        errors={{ amount: errors.amount, date: errors.localDate, category: errors.categoryId,
          subcategory: errors.subcategoryId ?? (category && draft.subcategoryId && !subcategory ? "Choose the subcategory again." : undefined),
          source: errors.source, note: errors.note }} />}
      {picker.sheet}
      {dateEntry !== undefined && <Modal onRequestClose={() => setDateEntry(undefined)} animationType="none">
        <DetailFrame title="Transaction date" close={() => setDateEntry(undefined)}
          footer={<Action kind="primary" label="Apply date" onPress={() => {
            const error = prepareExpense({ ...draft, localDate: dateEntry }, account.localDate).errors.localDate;
            if (error) { setDateError(error); return; }
            change("localDate", dateEntry.trim());
            setDateEntry(undefined);
          }} />}>
          <Field label="Date (YYYY-MM-DD)" value={dateEntry} error={dateError}
            onChangeText={(date) => { setDateError(undefined); setDateEntry(date); }} maxLength={10} autoCorrect={false} autoCapitalize="none" />
          <Action label="Use today" onPress={() => { setDateError(undefined); setDateEntry(account.localDate); }} />
        </DetailFrame>
      </Modal>}
    </>}
  </DetailFrame>;
}
