import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { Action, Copy, MoneyRow, MonthStepper, Segments, SelectorPair, usePicker } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";

import { AccountApiError, type Transaction, type TransactionType } from "@/auth/account-api";
import { useFinance } from "@/finance/finance-context";
import { PendingMutationNotice } from "@/finance/pending-mutation-notice";
import { adjacentMonth, formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { FinancialSessionMessage, FinanceButton, ReadMessage } from "@/finance/read-states";
import { useAppearance } from "@/theme/appearance";

type Filters = { type?: TransactionType; categoryId?: string; subcategoryId?: string; withoutSubcategory?: "true" };
type Selector = "categoryId" | "subcategoryId";
type Continuation = { month: string; cursor: string };
const titles = { categoryId: "Category", subcategoryId: "Subcategory" };
const types = ["All", "Income", "Expense"] as const;
const noCategories = [{ id: "", label: "All categories" }];
const noSubcategories = [{ id: "", label: "All subcategories" }];
const noSubcategory = { id: ":none", label: "No subcategory" };

const TransactionRow = memo(function TransactionRow({ transaction, currency, first, last }: {
  transaction: Transaction; currency: string; first: boolean; last: boolean;
}) {
  const { palette } = useAppearance();
  const { amount, type, category, subcategory, source, note } = transaction;
  const income = type === "INCOME";
  const secondary = [subcategory?.name, source, note ? "Has note" : null, category.isArchived ? "Archived" : null].filter(Boolean).join(" · ");
  const signedAmount = income ? "+" + formatMoney(amount, currency) : formatMoney("-" + amount, currency);
  return <View style={[styles.row, { backgroundColor: palette.card },
    first && { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
    last && { borderBottomLeftRadius: 12, borderBottomRightRadius: 12, marginBottom: 8 }]}>
    <MoneyRow title={category.name} subtitle={secondary} amount={signedAmount}
      icon={income ? "income" : "expense"} tone={income ? "success" : "destructive"}
      onPress={() => router.push({ pathname: "/transaction-detail", params: { id: transaction.id } })} />
  </View>;
});

export default function TransactionsScreen() {
  const { scope, account, palette, entryRecovery, historyViewRef, historyDrillRef } = useFinance();
  const { nativeHeaderInset, ...scroll } = useWorkspaceScroll("Transactions");
  const picker = usePicker();
  const [selectedMonth, setSelectedMonth] = useState<string>();
  const [filters, setFilters] = useState<Filters>({});
  const [checkedExpense, setCheckedExpense] = useState<string>();
  const [reviewError, setReviewError] = useState("");
  const [reviewResult, setReviewResult] = useState("");
  const month = selectedMonth ?? account.currentMonth;
  useFocusEffect(useCallback(() => {
    const drill = historyDrillRef.current;
    if (drill) {
      historyDrillRef.current = null;
      const { month, ...nextFilters } = drill;
      setSelectedMonth(month);
      setFilters(nextFilters);
    }
  }, [historyDrillRef]));
  useEffect(() => {
    if (scope.ready) historyViewRef.current = { ...filters, month };
  }, [scope.ready, historyViewRef, filters, month]);
  const pendingExpense = scope.pendingExpense;
  const isFiltered = Boolean(filters.type || filters.categoryId || filters.subcategoryId || filters.withoutSubcategory);
  const reviewingMonth = pendingExpense?.month === month && !isFiltered;
  const categories = useQuery({
    queryKey: ["finance", "categories", filters.type],
    queryFn: ({ signal }) => scope.categories(filters.type, signal),
    staleTime: 30_000,
    enabled: scope.ready,
  });
  const history = useInfiniteQuery({
    queryKey: ["finance", "transactions", month, account.currency, filters.type, filters.categoryId, filters.subcategoryId, filters.withoutSubcategory],
    queryFn: ({ signal, pageParam }) => scope.transactions({ ...filters, month, ...pageParam }, signal),
    initialPageParam: null as Continuation | null,
    getNextPageParam: (last) => last.nextCursor ? { cursor: last.nextCursor, month: last.month } : undefined,
    staleTime: 30_000,
    enabled: scope.ready,
  });
  const pages = history.data?.pages;
  const sections = useMemo(() => {
    const seen = new Set<string>();
    const grouped = new Map<string, Transaction[]>();
    for (const page of pages ?? []) {
      for (const row of page.items) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        const sameDate = grouped.get(row.localDate);
        if (sameDate) sameDate.push(row);
        else grouped.set(row.localDate, [row]);
      }
    }
    return [...grouped].map(([date, data]) => ({ date, data }));
  }, [pages]);
  if (!scope.ready) {
    return <View style={{ flex: 1, backgroundColor: palette.background, paddingTop: nativeHeaderInset }}>
      <FinancialSessionMessage />
    </View>;
  }
  const activeCategory = categories.data?.find((item) => item.id === filters.categoryId);
  const availableCategories = activeCategory ? [activeCategory] : categories.data ?? [];
  const availableSubcategories = availableCategories.flatMap((category) => category.subcategories.map((item) => ({
    ...item, label: item.name, detail: activeCategory ? undefined : category.name,
  })));
  const categoryOptions = [...noCategories, ...(categories.data ?? []).map((item) => ({
    id: item.id, label: item.name, detail: item.isArchived ? "Archived" : undefined,
  }))];
  const options = { categoryId: categoryOptions, subcategoryId: [...noSubcategories, noSubcategory, ...availableSubcategories] };

  function chooseFilter(key: Selector) {
    picker.open({ title: titles[key], options: options[key],
      selected: key === "subcategoryId" && filters.withoutSubcategory ? noSubcategory.id : filters[key] ?? "", choose: (id) => {
      const value = id || undefined;
      if (key === "categoryId") setFilters((state) => state.categoryId === value ? state : { type: state.type, categoryId: value });
      else setFilters((state) => ({ ...state, subcategoryId: id === noSubcategory.id ? undefined : value,
        withoutSubcategory: id === noSubcategory.id ? "true" : undefined }));
    } });
  }

  function refresh() {
    void history.refetch();
    void categories.refetch();
  }

  async function reviewPending() {
    if (!pendingExpense) return;
    setReviewError("");
    setCheckedExpense(undefined);
    if (!reviewingMonth) {
      setSelectedMonth(pendingExpense.month);
      setFilters({});
      return;
    }
    const result = await history.refetch();
    if (result.isSuccess && result.data.pages[0]?.month === pendingExpense.month) setCheckedExpense(pendingExpense.key);
    else setReviewError("Couldn’t refresh this month. Check your connection and try again.");
  }

  async function confirmReview() {
    if (!pendingExpense || !reviewingMonth || checkedExpense !== pendingExpense.key) return;
    try {
      const result = await scope.reconcileExpense(pendingExpense);
      if (result) {
        entryRecovery.write();
        setCheckedExpense(undefined);
        setReviewError("");
        setReviewResult(result.status === "recorded" ? "The previous transaction was recorded. No replacement was sent."
          : "The previous transaction wasn’t recorded. You can now submit a new transaction.");
      } else {
        setReviewError("Couldn’t clear the interrupted save. Try again.");
      }
    } catch {
      // The session ended and this screen is leaving the stack.
    }
  }

  const hasData = history.data !== undefined;
  const cursorRejected = history.error instanceof AccountApiError && history.error.code === "INVALID_CURSOR";
  const filterRejected = history.error instanceof AccountApiError && history.error.code === "VALIDATION_FAILED";
  const activeSubcategory = availableSubcategories.find((item) => item.id === filters.subcategoryId);
  const prev = adjacentMonth(month, -1);
  const next = adjacentMonth(month, 1);
  function chooseMonth() {
    const choices = new Set([month, account.currentMonth]);
    let before = month;
    let after = month;
    for (let distance = 0; distance < 12; distance++) {
      before = adjacentMonth(before, -1);
      after = adjacentMonth(after, 1);
      choices.add(before);
      choices.add(after);
    }
    picker.open({ title: "Choose month", ordered: true, selected: month,
      options: [...choices].sort().reverse().map((id) => ({ id, label: formatPeriod(id) })), choose: setSelectedMonth });
  }
  return (
    <>
      <SectionList
        {...scroll}
        contentContainerStyle={[styles.content, { paddingTop: nativeHeaderInset + 16 }]}
        sections={sections}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <Copy variant="label" accessibilityRole="header" style={styles.date}>{formatLocalDate(section.date)}</Copy>}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index, section }) => <TransactionRow transaction={item} first={index === 0} last={index === section.data.length - 1}
          currency={history.data?.pages[0]?.currency ?? account.currency} />}
        refreshControl={<RefreshControl refreshing={history.isRefetching} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}
        ListHeaderComponent={(
          <View style={styles.controls}>
            <PendingMutationNotice />
            {!!reviewResult && <Text accessibilityLiveRegion="polite" style={{ color: palette.foreground }}>{reviewResult}</Text>}
            {pendingExpense && <View style={[styles.review, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text style={{ color: palette.foreground }}>Check whether the interrupted transaction saved in {formatPeriod(pendingExpense.month)}.</Text>
              <FinanceButton label={reviewingMonth ? "Refresh month for review" : "Open month for review"}
                onPress={() => void reviewPending()} disabled={scope.savingExpense || history.isFetching} />
              {reviewingMonth && checkedExpense === pendingExpense.key && <FinanceButton label="Confirm previous save"
                onPress={() => void confirmReview()} disabled={scope.savingExpense} />}
              {!!reviewError && <Text accessibilityLiveRegion="polite" style={{ color: palette.destructive }}>{reviewError}</Text>}
            </View>}
            <MonthStepper label={formatPeriod(month)} open={chooseMonth}
              previous={prev !== month ? () => setSelectedMonth(prev) : undefined}
              next={next !== month ? () => setSelectedMonth(next) : undefined} />
            <Segments options={types} label="Transaction type" value={filters.type === "INCOME" ? "Income" : filters.type === "EXPENSE" ? "Expense" : "All"}
              choose={(type) => setFilters({ type: type === "Income" ? "INCOME" : type === "Expense" ? "EXPENSE" : undefined })} />
            <SelectorPair surface labelAlign="center" first={{ label: activeCategory?.name ?? "All categories",
              onPress: () => chooseFilter("categoryId"), disabled: !categories.data }}
              second={{ label: filters.withoutSubcategory ? noSubcategory.label : activeSubcategory?.name ?? "All subcategories",
                onPress: () => chooseFilter("subcategoryId"), disabled: !categories.data }} />
            {(selectedMonth !== undefined || isFiltered) && <View style={styles.filters}>
              {selectedMonth !== undefined && <Action label="Current month" kind="text" onPress={() => setSelectedMonth(undefined)} />}
              {isFiltered && <Action label="Reset filters" kind="text" onPress={() => setFilters({})} />}
            </View>}
            {categories.isPending && <ReadMessage message="Loading classification filters…" busy />}
            {categories.isError && <ReadMessage message="Couldn’t refresh classification filters." onRetry={() => void categories.refetch()} />}
            {filterRejected && <ReadMessage message="These filters are no longer available." retryLabel="Clear filters" onRetry={() => setFilters({})} />}
            {history.isRefetchError && !filterRejected && <ReadMessage message="Couldn’t refresh transactions." onRetry={refresh} />}
          </View>)}
        ListEmptyComponent={
          history.isPending ? <ReadMessage message="Loading transactions…" busy />
            : history.isError && !hasData && !filterRejected ? <ReadMessage message="Couldn’t load transactions." onRetry={refresh} />
              : history.isSuccess ? <ReadMessage message={isFiltered
                ? "No transactions match these filters." : "No transactions in this month."} /> : undefined
        }
        ListFooterComponent={history.hasNextPage ? (
          <View style={styles.footer}>
            {cursorRejected ? <ReadMessage message="This list changed." retryLabel="Refresh transactions" onRetry={refresh} />
              : history.isFetchNextPageError ? <ReadMessage message="Couldn’t load more transactions." onRetry={() => void history.fetchNextPage()} />
                : <FinanceButton label={history.isFetchingNextPage ? "Loading more…" : "Load more"} onPress={() => void history.fetchNextPage()} disabled={history.isFetching} />}
        </View>) : undefined}
      />
      {picker.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
  controls: { gap: 10, marginBottom: 10 },
  review: { gap: 8, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  date: { marginBottom: 8, marginTop: 4 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { paddingHorizontal: 10 },
  footer: { paddingVertical: 10 },
});
