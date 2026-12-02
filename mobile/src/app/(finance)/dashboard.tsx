import { useQuery } from "@tanstack/react-query";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useFinance } from "@/finance/finance-context";
import { formatMoney, formatPeriod } from "@/finance/format";
import { FinancialSessionMessage, ReadMessage } from "@/finance/read-states";

export default function DashboardScreen() {
  const { scope, account, palette, fontsLoaded } = useFinance();
  const query = useQuery({
    queryKey: ["finance", "dashboard", account.localDate, account.currency, account.timeZone],
    queryFn: ({ signal }) => scope.dashboard(signal),
    staleTime: 30_000,
    enabled: scope.ready,
  });
  const summary = query.data;
  const refresh = () => { if (scope.ready) void query.refetch(); };
  const fonts = {
    label: fontsLoaded ? "Inter_400Regular" : undefined,
    title: fontsLoaded ? "Inter_600SemiBold" : undefined,
    amount: fontsLoaded ? "JetBrainsMono_500Medium" : undefined,
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.background }}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}
      >
        <Text accessibilityRole="header" style={[styles.pageTitle, { color: palette.foreground, fontFamily: fonts.title }]}>Dashboard</Text>
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text accessibilityRole="header" style={[styles.heading, { color: palette.foreground, fontFamily: fonts.title }]}>Monthly Snapshot</Text>
          {scope.ready && <Text style={{ color: palette.mutedForeground, fontFamily: fonts.label }}>{formatPeriod(summary?.month ?? account.currentMonth)}</Text>}
          {!scope.ready && <FinancialSessionMessage />}
          {scope.ready && summary && (
            <>
              <View style={styles.metric}>
                <Text style={{ color: palette.mutedForeground, fontFamily: fonts.label }}>Net left</Text>
                <Text style={[styles.net, { color: summary.netLeft.startsWith("-") ? palette.destructive : palette.foreground, fontFamily: fonts.amount }]}>
                  {formatMoney(summary.netLeft, summary.currency)}
                </Text>
              </View>
              <View style={[styles.totals, { borderColor: palette.border }]}>
                <View style={styles.metric}>
                  <Text style={{ color: palette.mutedForeground, fontFamily: fonts.label }}>Actual income</Text>
                  <Text style={[styles.amount, { color: palette.success, fontFamily: fonts.amount }]}>{formatMoney(summary.actualIncome, summary.currency)}</Text>
                </View>
                <View style={styles.metric}>
                  <Text style={{ color: palette.mutedForeground, fontFamily: fonts.label }}>Actual expenses</Text>
                  <Text style={[styles.amount, { color: palette.foreground, fontFamily: fonts.amount }]}>{formatMoney(summary.actualExpense, summary.currency)}</Text>
                </View>
              </View>
              {summary.actualIncome === "0.00" && summary.actualExpense === "0.00" && <ReadMessage message="No transactions this month." />}
            </>
          )}
          {scope.ready && query.isPending && <ReadMessage message="Loading monthly totals…" busy />}
          {scope.ready && query.isError && <ReadMessage message={summary ? "Couldn’t refresh monthly totals." : "Couldn’t load monthly totals."} onRetry={refresh} />}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  pageTitle: { fontSize: 30, fontWeight: "600" },
  card: { padding: 18, borderWidth: 1, borderRadius: 16, gap: 8 },
  heading: { fontSize: 20, fontWeight: "600" },
  metric: { gap: 5, flexShrink: 1 },
  net: { fontSize: 32, marginBottom: 8 },
  totals: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 18, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, marginTop: 6 },
  amount: { fontSize: 19 },
});
