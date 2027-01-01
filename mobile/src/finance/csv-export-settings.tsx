import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Platform } from "react-native";

import { AccountApiError } from "@/auth/account-api";
import { Action, Card, Copy, Feedback, MonthStepper, usePicker } from "@/components/native-ui";
import { useFinance } from "@/finance/finance-context";
import { adjacentMonth, formatPeriod } from "@/finance/format";
import { saveCsvExport, shareCsvExport } from "./csv-files";

const spreadsheetWarning = "Spreadsheet apps may treat some text as formulas or change dates, amounts and identifiers.";

export function CsvExportSettingsCard() {
  const { scope, account } = useFinance();
  const [selected, setSelected] = useState<string>();
  const month = selected ?? account.currentMonth;
  const previous = adjacentMonth(month, -1);
  const next = adjacentMonth(month, 1);
  const picker = usePicker();
  const task = useRef<AbortController | null>(null);
  const focused = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  useEffect(() => () => task.current?.abort(), [scope.cache, scope.ready]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; task.current?.abort(); };
  }, []));

  async function exportMonth(destination: "save" | "share") {
    if (task.current || !scope.ready || !focused.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setMessage(undefined);
    try {
      const csv = await scope.exportCsv(month, controller.signal);
      if (controller.signal.aborted) return;
      if (!csv) setMessage("There are no transactions in this month.");
      else if (destination === "save") {
        if (await saveCsvExport(month, csv.chunks, csv.length, controller.signal)) setMessage("CSV saved.");
      } else await shareCsvExport(month, csv.chunks, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof AccountApiError && error.code === "EXPORT_TOO_LARGE"
        ? "This month exceeds the mobile export size limit. You can export it from Settings on the web."
        : "Could not open the CSV. Check your connection or file provider and try again.");
    } finally {
      if (task.current === controller) task.current = null;
      setBusy(false);
    }
  }

  function choose(value: string) {
    setSelected(value);
    setMessage(undefined);
  }

  function chooseDestination() {
    if (Platform.OS !== "android") { void exportMonth("share"); return; }
    Alert.alert("Export CSV", `Transactions for ${formatPeriod(month)}\n\n${spreadsheetWarning}`, [
      { text: "Cancel", style: "cancel" },
      { text: "Share CSV", onPress: () => void exportMonth("share") },
      { text: "Save to device", onPress: () => void exportMonth("save") },
    ]);
  }

  return <Card title="CSV export">
    <Copy tone="mutedForeground">Save or share a CSV with the date, type, category, subcategory, amount, source and note for the selected month.</Copy>
    {scope.ready && <>
      <MonthStepper label={formatPeriod(month)} previous={busy || previous === month ? undefined : () => choose(previous)}
        next={busy || next === month ? undefined : () => choose(next)} open={() => {
          if (busy) return;
          const options = new Set([account.currentMonth, ...Array.from({ length: 25 }, (_, i) => adjacentMonth(month, i - 12))]);
          picker.open({ title: "Export month", selected: month, ordered: true,
            options: [...options].sort().reverse().map((id) => ({ id, label: formatPeriod(id) })), choose });
        }} />
      <Copy>{spreadsheetWarning}</Copy>
      <Action label="Export CSV" kind="primary" disabled={busy} accessibilityHint={spreadsheetWarning} onPress={chooseDestination} />
      {busy && <Feedback text="Preparing CSV…" busy />}
      {!!message && <Feedback text={message} />}
      {picker.sheet}
    </>}
  </Card>;
}
