import { useQuery } from "@tanstack/react-query";
import { uuid } from "expo";
import { router } from "expo-router";
import { useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { emptyExpense, prepareExpense, type ExpenseDraft, type ExpenseErrors } from "@/finance/expense-draft";
import { useFinance } from "@/finance/finance-context";
import { formatPeriod } from "@/finance/format";
import { FinanceButton, FinancialSessionMessage, ReadMessage } from "@/finance/read-states";
import { TransactionFilter } from "@/finance/transaction-filter";

function FieldError({ message }: { message?: string }) {
  const { palette } = useFinance();
  return message ? <Text accessibilityLiveRegion="polite" style={{ color: palette.destructive }}>{message}</Text> : null;
}

function ExpenseField({ label, error, ...input }: TextInputProps & { label: string; error?: string }) {
  const { palette } = useFinance();
  return (
    <View style={styles.field}>
      <Text style={{ color: palette.foreground, fontWeight: "600" }}>{label}</Text>
      <TextInput
        {...input}
        accessibilityLabel={label}
        selectionColor={palette.accent}
        placeholderTextColor={palette.mutedForeground}
        style={[styles.input, input.multiline && styles.note, {
          color: palette.foreground, borderColor: error ? palette.destructive : palette.border, backgroundColor: palette.card,
        }]}
      />
      <FieldError message={error} />
    </View>
  );
}

export default function AddExpenseScreen() {
  const { scope, account, palette, fontsLoaded } = useFinance();
  const [draft, setDraft] = useState(emptyExpense);
  const [errors, setErrors] = useState<ExpenseErrors>({});
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState(false);
  const [picker, setPicker] = useState<"category" | "subcategory" | null>(null);
  const categories = useQuery({
    queryKey: ["finance", "entry-categories", "EXPENSE"],
    queryFn: ({ signal }) => scope.categories("EXPENSE", signal, false),
    enabled: scope.ready, staleTime: 30_000,
  });
  const choices = categories.data?.filter((item) => !item.isArchived && item.type === "EXPENSE") ?? [];
  const category = choices.find((item) => item.id === draft.categoryId);
  const subcategory = category?.subcategories.find((item) => item.id === draft.subcategoryId);
  const { input, errors: draftErrors } = prepareExpense(draft, account.localDate);
  const pending = scope.pendingExpense;
  const matchingRetry = !!pending && scope.canRetryExpense(input);
  const available = !!category && (!draft.subcategoryId || !!subcategory);
  const editable = !scope.savingExpense;

  function change<K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value, ...(key === "categoryId" ? { subcategoryId: null } : {}) }));
    setErrors((current) => ({ ...current, [key]: undefined, ...(key === "categoryId" ? { subcategoryId: undefined } : {}) }));
    setNotice("");
    setSaved(false);
  }

  function reviewPending() {
    if (pending) router.navigate("/(finance)/transactions");
  }

  async function submit() {
    const submissionErrors = { ...draftErrors };
    if (!matchingRetry && !category && draft.categoryId) submissionErrors.categoryId = "Choose an active expense category.";
    if (!matchingRetry && category && draft.subcategoryId && !subcategory) {
      submissionErrors.subcategoryId = "Choose a subcategory within this category.";
    }
    setErrors(submissionErrors);
    if (Object.keys(submissionErrors).length) return;
    Keyboard.dismiss();
    setDraft((current) => ({ ...current, localDate: input.localDate }));
    setNotice("");
    try {
      const result = await scope.saveExpense(input, () => uuid.v4());
      if (result.status === "saved") {
        setDraft(emptyExpense);
        setSaved(true);
      } else if (result.status === "rejected") {
        setErrors(result.error.fieldErrors ?? {});
        setNotice(result.error.retryAfterSeconds ? `Try again in ${result.error.retryAfterSeconds} seconds.`
          : Object.keys(result.error.fieldErrors ?? {}).length ? "Check the fields below." : "The expense wasn’t saved. Try again.");
      } else if (result.status === "uncertain") {
        setNotice("We couldn’t confirm the save. Retry this same expense or check transaction history.");
      } else if (result.status === "reconcile") {
        setNotice("Check transaction history before starting a replacement.");
      } else if (result.status === "storage" || result.status === "unavailable") {
        setNotice(result.status === "storage" ? "Secure storage is unavailable. Try saving again." : "Reconnect and try again.");
      }
    } catch {
      // The session changed while saving. The old draft is being removed with its screen.
    }
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.background }}>
      {!scope.ready ? <FinancialSessionMessage /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text accessibilityRole="header" style={[styles.title, {
              color: palette.foreground, fontFamily: fontsLoaded ? "Inter_600SemiBold" : undefined,
            }]}>Add Expense</Text>
            {saved && <Text accessibilityLiveRegion="polite" style={{ color: palette.success }}>Expense saved.</Text>}
            {!!notice && <Text accessibilityLiveRegion="polite" style={{ color: palette.foreground }}>{notice}</Text>}
            {pending && !scope.savingExpense && (
              <View style={styles.field}>
                <Text style={{ color: palette.mutedForeground }}>
                  {matchingRetry ? "You can retry this exact expense safely." : `Check ${formatPeriod(pending.month)} in Transactions before saving a replacement.`}
                </Text>
                <FinanceButton label="Review transaction history" onPress={reviewPending} />
              </View>
            )}
            {categories.isPending && <ReadMessage message="Loading expense categories…" busy />}
            {categories.isError && <ReadMessage message="Couldn’t load expense categories." onRetry={() => void categories.refetch()} />}
            {categories.isSuccess && !choices.length && !matchingRetry ? (
              <ReadMessage message="Create or restore an expense category on the web to add an expense." />
            ) : (
              <>
                <ExpenseField label={`Amount (${account.currency})`} value={draft.amount} onChangeText={(text) => change("amount", text)}
                  keyboardType="decimal-pad" maxLength={16} placeholder="0.00" editable={editable} error={errors.amount} />
                <ExpenseField label="Transaction date" value={draft.localDate ?? account.localDate} onChangeText={(text) => change("localDate", text)}
                  placeholder="YYYY-MM-DD" autoCorrect={false} autoCapitalize="none" maxLength={10} editable={editable} error={errors.localDate} />
                <View style={styles.field}>
                  <Text style={{ color: palette.foreground, fontWeight: "600" }}>Category</Text>
                  <FinanceButton label={category?.name ?? (draft.categoryId ? "Selected category" : "Choose category")} disabled={!editable || !choices.length}
                    onPress={() => setPicker("category")} />
                  <FieldError message={errors.categoryId} />
                </View>
                {(!!category?.subcategories.length || !!draft.subcategoryId) && <View style={styles.field}>
                  <Text style={{ color: palette.foreground, fontWeight: "600" }}>Subcategory (optional)</Text>
                  <FinanceButton label={subcategory?.name ?? (draft.subcategoryId ? "Select again" : "None")}
                    disabled={!editable} onPress={() => setPicker("subcategory")} />
                  <FieldError message={errors.subcategoryId} />
                </View>}
                <ExpenseField label="Source (optional)" value={draft.source} onChangeText={(text) => change("source", text)}
                  maxLength={120} editable={editable} error={errors.source} />
                <ExpenseField label="Note (optional)" value={draft.note} onChangeText={(text) => change("note", text)}
                  multiline maxLength={500} editable={editable} error={errors.note} />
                <FinanceButton label={scope.savingExpense ? "Saving…" : matchingRetry ? "Retry save" : "Save expense"}
                  onPress={() => void submit()} disabled={!editable || (!!pending && !matchingRetry) || (!choices.length && !matchingRetry)}
                  primary />
                {!pending && category && !available && !errors.subcategoryId &&
                  <FieldError message="The selected subcategory changed. Choose it again before saving." />}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      {scope.ready && picker && (
        <TransactionFilter title={picker === "category" ? "Expense category" : "Subcategory"}
          options={picker === "category" ? choices.map(({ id, name }) => ({ id, label: name }))
            : [{ id: null, label: "None" }, ...(category?.subcategories ?? []).map(({ id, name }) => ({ id, label: name }))]}
          selected={picker === "category" ? draft.categoryId : draft.subcategoryId}
          onClose={() => setPicker(null)}
          onSelect={(id) => {
            if (picker === "category") change("categoryId", id ?? "");
            else change("subcategoryId", id);
            setPicker(null);
          }} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  title: { fontSize: 30, fontWeight: "600" },
  field: { gap: 6 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 17 },
  note: { minHeight: 80, textAlignVertical: "top" },
});
