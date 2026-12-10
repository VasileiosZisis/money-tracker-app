import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { Copy, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";

import { AccountApiError, type Transaction, type TransactionType } from "@/auth/account-api";
import { useFinance } from "@/finance/finance-context";
import { adjacentMonth, formatLocalDate, formatMoney, formatPeriod } from "@/finance/format";
import { FinancialSessionMessage, FinanceButton, ReadMessage } from "@/finance/read-states";
import { TransactionFilter, type FilterOption } from "@/finance/transaction-filter";

type Filters = { type?: TransactionType; categoryId?: string; subcategoryId?: string };
type Selector = "categoryId" | "subcategoryId";
type Continuation = { month: string; cursor: string };
const titles = { categoryId: "Category", subcategoryId: "Subcategory" };
const types = ["All", "Income", "Expense"] as const;
const noCategories = [{ id: null, label: "All categories" }];
const noSubcategories = [{ id: null, label: "All subcategories" }];

function TransactionRow({ transaction, currency }: { transaction: Transaction; currency: string }) {
  const { palette, fontsLoaded } = useFinance();
  const { amount, type, localDate, category, subcategory, source, note } = transaction;
  const income = type === "INCOME";
  const classification = [category.name, subcategory?.name, category.isArchived ? "Archived" : null].filter(Boolean).join(" · ");
  const secondary = [subcategory?.name, source, category.isArchived ? "Archived" : null].filter(Boolean).join(" · ");
  const signedAmount = income ? "+" + formatMoney(amount, currency) : formatMoney("-" + amount, currency);
  return (
    <View
      accessible
      accessibilityLabel={[income ? "Income" : "Expense", signedAmount, classification, source, formatLocalDate(localDate), note].filter(Boolean).join(", ")}
      style={[styles.row, { borderColor: palette.border, backgroundColor: palette.card }]}
    >
      <View style={styles.rowTop}>
        <Text style={[styles.rowTitle, { color: palette.foreground, fontFamily: fontsLoaded ? "Inter_600SemiBold" : undefined }]}>{category.name}</Text>
        <Text style={[styles.amount, { color: income ? palette.success : palette.destructive, fontFamily: fontsLoaded ? "JetBrainsMono_500Medium" : undefined }]}>
          {signedAmount}
        </Text>
      </View>
      {secondary && <Text style={{ color: palette.mutedForeground }}>{secondary}</Text>}
      <Text style={{ color: palette.mutedForeground }}>{formatLocalDate(localDate)}</Text>
      {note && <Text style={{ color: palette.mutedForeground }}>{note}</Text>}
    </View>
  );
}

export default function TransactionsScreen() {
  const { scope, account, palette, entryRecovery } = useFinance();
  const scroll = useWorkspaceScroll("Transactions");
  const [selectedMonth, setSelectedMonth] = useState<string>();
  const [filters, setFilters] = useState<Filters>({});
  const [selector, setSelector] = useState<Selector | null>(null);
  const [checkedExpense, setCheckedExpense] = useState<string>();
  const [reviewError, setReviewError] = useState("");
  const [reviewResult, setReviewResult] = useState("");
  const month = selectedMonth ?? account.currentMonth;
  const pendingExpense = scope.pendingExpense;
  const reviewingMonth = pendingExpense?.month === month && !filters.type && !filters.categoryId && !filters.subcategoryId;
  const categories = useQuery({
    queryKey: ["finance", "categories", filters.type],
    queryFn: ({ signal }) => scope.categories(filters.type, signal),
    staleTime: 30_000,
    enabled: scope.ready,
  });
  const history = useInfiniteQuery({
    queryKey: ["finance", "transactions", month, account.currency, filters.type, filters.categoryId, filters.subcategoryId],
    queryFn: ({ signal, pageParam }) => scope.transactions({ ...filters, month, ...pageParam }, signal),
    initialPageParam: null as Continuation | null,
    getNextPageParam: (last) => last.nextCursor ? { cursor: last.nextCursor, month: last.month } : undefined,
    staleTime: 30_000,
    enabled: scope.ready,
  });
  if (!scope.ready) {
    return <View style={{ flex: 1, backgroundColor: palette.background }}>
      <FinancialSessionMessage />
    </View>;
  }
  const distinct = new Map<string, Transaction>();
  for (const page of history.data?.pages ?? []) {
    for (const item of page.items) if (!distinct.has(item.id)) distinct.set(item.id, item);
  }
  const rows = [...distinct.values()];
  const grouped = new Map<string, Transaction[]>();
  for (const row of rows) {
    const sameDate = grouped.get(row.localDate);
    if (sameDate) sameDate.push(row);
    else grouped.set(row.localDate, [row]);
  }
  const sections = [...grouped].map(([date, data]) => ({ date, data }));
  const activeCategory = categories.data?.find((item) => item.id === filters.categoryId);
  const availableCategories = activeCategory ? [activeCategory] : categories.data ?? [];
  const availableSubcategories = availableCategories.flatMap((category) => category.subcategories.map((item) => ({
    ...item, label: item.name, detail: activeCategory ? undefined : category.name,
  })));
  const categoryOptions: FilterOption[] = [...noCategories, ...(categories.data ?? []).map((item) => ({
    id: item.id, label: item.name, detail: item.isArchived ? "Archived" : undefined,
  }))];
  const options = { categoryId: categoryOptions, subcategoryId: [...noSubcategories, ...availableSubcategories] };

  function choose(id: string | null) {
    const value = id ?? undefined;
    if (selector === "categoryId") setFilters({ type: filters.type, categoryId: value });
    if (selector === "subcategoryId") setFilters({ ...filters, subcategoryId: value });
    setSelector(null);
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
        setReviewResult(result.status === "recorded" ? "The previous expense was recorded. No replacement was sent."
          : "The previous expense wasn’t recorded. You can now submit a new expense.");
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
  return (
    <>
      <SectionList
        {...scroll}
        contentContainerStyle={styles.content}
        sections={sections}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <Copy variant="label" accessibilityRole="header" style={styles.date}>{formatLocalDate(section.date)}</Copy>}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <TransactionRow transaction={item} currency={history.data?.pages[0]?.currency ?? account.currency} />}
        refreshControl={<RefreshControl refreshing={history.isRefetching} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}
        ListHeaderComponent={(
          <View style={styles.controls}>
            {!!reviewResult && <Text accessibilityLiveRegion="polite" style={{ color: palette.foreground }}>{reviewResult}</Text>}
            {pendingExpense && <View style={[styles.review, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text style={{ color: palette.foreground }}>Check whether the interrupted expense saved in {formatPeriod(pendingExpense.month)}.</Text>
              <FinanceButton label={reviewingMonth ? "Refresh month for review" : "Open month for review"}
                onPress={() => void reviewPending()} disabled={scope.savingExpense || history.isFetching} />
              {reviewingMonth && checkedExpense === pendingExpense.key && <FinanceButton label="Confirm previous save"
                onPress={() => void confirmReview()} disabled={scope.savingExpense} />}
              {!!reviewError && <Text accessibilityLiveRegion="polite" style={{ color: palette.destructive }}>{reviewError}</Text>}
            </View>}
            <View style={styles.month}>
              <FinanceButton label="‹" accessibilityLabel="Previous month" onPress={() => setSelectedMonth(prev)} disabled={prev === month} />
              <Text accessibilityLiveRegion="polite" style={[styles.period, { color: palette.foreground }]}>{formatPeriod(month)}</Text>
              <FinanceButton label="›" accessibilityLabel="Next month" onPress={() => setSelectedMonth(next)} disabled={next === month} />
            </View>
            <Segments options={types} label="Transaction type" value={filters.type === "INCOME" ? "Income" : filters.type === "EXPENSE" ? "Expense" : "All"}
              choose={(type) => setFilters({ type: type === "Income" ? "INCOME" : type === "Expense" ? "EXPENSE" : undefined })} />
            <View style={styles.filters}>
              <FinanceButton label={activeCategory?.name ?? (filters.categoryId ? "Selected category" : "All categories")} onPress={() => setSelector("categoryId")} selected={!!filters.categoryId} disabled={!categories.data} />
              <FinanceButton label={activeSubcategory?.name ?? (filters.subcategoryId ? "Selected subcategory" : "All subcategories")} onPress={() => setSelector("subcategoryId")} selected={!!filters.subcategoryId} disabled={!categories.data} />
              {selectedMonth !== undefined && <FinanceButton label="This month" onPress={() => setSelectedMonth(undefined)} />}
              {!!(filters.type || filters.categoryId || filters.subcategoryId) && <FinanceButton label="Reset filters" onPress={() => setFilters({})} />}
            </View>
            {categories.isPending && <ReadMessage message="Loading classification filters…" busy />}
            {categories.isError && <ReadMessage message="Couldn’t refresh classification filters." onRetry={() => void categories.refetch()} />}
            {filterRejected && <ReadMessage message="These filters are no longer available." retryLabel="Clear filters" onRetry={() => setFilters({})} />}
            {history.isRefetchError && !filterRejected && <ReadMessage message="Couldn’t refresh transactions." onRetry={refresh} />}
          </View>)}
        ListEmptyComponent={
          history.isPending ? <ReadMessage message="Loading transactions…" busy />
            : history.isError && !hasData && !filterRejected ? <ReadMessage message="Couldn’t load transactions." onRetry={refresh} />
              : history.isSuccess ? <ReadMessage message="No transactions match these filters." /> : undefined
        }
        ListFooterComponent={history.hasNextPage ? (
          <View style={styles.footer}>
            {cursorRejected ? <ReadMessage message="This list changed." retryLabel="Refresh transactions" onRetry={refresh} />
              : history.isFetchNextPageError ? <ReadMessage message="Couldn’t load more transactions." onRetry={() => void history.fetchNextPage()} />
                : <FinanceButton label={history.isFetchingNextPage ? "Loading more…" : "Load more"} onPress={() => void history.fetchNextPage()} disabled={history.isFetching} />}
        </View>) : undefined}
      />
      {selector && <TransactionFilter title={titles[selector]} options={options[selector]} selected={filters[selector] ?? null} onSelect={choose} onClose={() => setSelector(null)} />}
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  controls: { gap: 14, marginBottom: 16 },
  review: { gap: 8, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  date: { marginBottom: 8, marginTop: 4 },
  month: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  period: { fontSize: 18, fontWeight: "600", flexShrink: 1, textAlign: "center" },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { padding: 14, borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, marginBottom: 9, gap: 4 },
  rowTop: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 7 },
  rowTitle: { fontSize: 16, fontWeight: "600", flexShrink: 1 },
  amount: { flexShrink: 1, fontSize: 16, textAlign: "right" },
  footer: { paddingVertical: 10 },
});
