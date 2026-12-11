import { useCallback, useEffect, useState, type PropsWithChildren } from "react";
import { Alert, BackHandler, Keyboard, View, useWindowDimensions } from "react-native";

import { Action, Card, Content, Copy, DetailFrame, Feedback, MonthStepper, SelectionSheet, usePicker } from "@/components/native-ui";
import { adjacentMonth, formatLocalDate, formatPeriod } from "@/finance/format";
import { usePreview } from "./context";
import { currentMonth, months } from "./fixtures";
import type { Scene } from "./preview-model";

export function MonthControl({ month, choose, choices = months }: {
  month: string; choose: (value: string) => void; choices?: readonly string[];
}) {
  const picker = usePicker();
  const previous = adjacentMonth(month, -1);
  const next = adjacentMonth(month, 1);
  return <>
    <MonthStepper label={formatPeriod(month)} previous={choices.includes(previous) && previous !== month ? () => choose(previous) : undefined}
      next={choices.includes(next) && next !== month ? () => choose(next) : undefined} open={() => picker.open({ title: "Choose month",
        options: [...choices].reverse().map((id) => ({ id, label: formatPeriod(id) })), ordered: true, selected: month, choose })} />
    {month !== currentMonth && choices.includes(currentMonth) && <Action label="Current month" kind="text" onPress={() => choose(currentMonth)} />}
    {picker.sheet}
  </>;
}

export function ScreenState() {
  const { scene, setScene } = usePreview();
  if (scene !== "Loading" && scene !== "Read error") return null;
  return <Card><Feedback busy={scene === "Loading"} text={scene === "Loading" ? "Loading fictional records…" : "Couldn’t load the fictional records."}
    retry={scene === "Read error" ? () => setScene("Reference") : undefined} />
    {scene === "Loading" && <Action label="Finish loading" onPress={() => setScene("Reference")} />}
  </Card>;
}

export const hasPreviewData = (scene: Scene) => scene !== "Loading" && scene !== "Read error";

export function useClassification() {
  const { data } = usePreview();
  return {
    name: (id: string) => data.classifications.find((item) => item.id === id)?.name ?? "Category unavailable",
    sub: (id?: string) => data.classifications.flatMap((item) => item.children).find((sub) => sub.id === id)?.name,
    options: (type?: "Expense" | "Income", includeArchived = false) => data.classifications
      .filter((item) => (!type || item.type === type) && (includeArchived || !item.archived))
      .map((item) => ({ id: item.id, label: item.name, detail: item.archived ? "Archived" : undefined })),
    subOptions: (id: string, type?: "Expense" | "Income", includeArchived = false) => data.classifications
      .filter((item) => (!id || id === item.id) && (!type || type === item.type) && (includeArchived || !item.archived))
      .flatMap((item) => item.children.map((sub) => ({ id: sub.id, label: sub.name, detail: id ? undefined : item.name }))),
  };
}

export function confirm(title: string, text: string, label: string, action: () => void, danger = false) {
  Alert.alert(title, text, [{ text: "Cancel", style: "cancel" }, { text: label, style: danger ? "destructive" : "default", onPress: action }]);
}

export function PreviewDetail({ title, children, active, dirty, busy, saving, edit = false, onSave }: PropsWithChildren<{
  title: string; active: boolean; dirty?: boolean; busy?: boolean; saving?: boolean; edit?: boolean; onSave?: { label: string; run: () => void };
}>) {
  const { close } = usePreview();
  const onClose = useCallback(() => {
    if (busy) return;
    if (dirty) confirm("Discard changes?", "Your unsaved changes in this fictional form will be lost.", "Discard", close, true);
    else close();
  }, [busy, close, dirty]);
  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (Keyboard.isVisible()) Keyboard.dismiss();
      else onClose();
      return true;
    });
    return () => subscription.remove();
  }, [active, onClose]);
  return <DetailFrame preview title={title} close={() => { Keyboard.dismiss(); onClose(); }} closeLabel={edit ? "Close" : "Back"}
    footer={onSave && <Action kind="primary" label={saving ? "Saving…" : onSave.label} onPress={onSave.run} disabled={busy} />}>
    {children}
  </DetailFrame>;
}

export function DateControl({ date, choose, today, close }: {
  date: string; choose: (value: string) => void; today: string; close: () => void;
}) {
  const [month, setMonth] = useState(date.slice(0, 7));
  const { width, fontScale } = useWindowDimensions();
  const grid = width >= 392 && fontScale <= 1.15;
  const choices = [...new Set([...months, today.slice(0, 7), date.slice(0, 7)])].sort();
  const [year, part] = month.split("-").map(Number);
  const dayCount = new Date(Date.UTC(year, part, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, part - 1, 1)).getUTCDay() + 6) % 7;
  return <SelectionSheet title="Transaction date" close={close}><Content>
    <Action label="Use today" kind="text" onPress={() => choose(today)} />
    <MonthControl month={month} choose={setMonth} choices={choices} />
    <View style={grid ? { flexDirection: "row", flexWrap: "wrap", gap: 4 } : { gap: 4 }}>
      {grid && ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <Copy key={day} variant="small"
        style={{ width: 48, textAlign: "center" }}>{day}</Copy>)}
      {Array.from({ length: grid ? offset + dayCount : dayCount }, (_, index) => {
        if (grid && index < offset) return <View key={index} style={{ width: 48 }} />;
        const day = index - (grid ? offset : 0) + 1;
        const id = month + "-" + String(day).padStart(2, "0");
        const absolute = formatLocalDate(id);
        return <View key={id} style={grid ? { width: 48 } : undefined}>
          <Action label={grid ? String(day) : absolute} accessibilityLabel={absolute} selected={id === date}
            onPress={() => choose(id)} />
        </View>;
      })}
    </View>
  </Content></SelectionSheet>;
}
