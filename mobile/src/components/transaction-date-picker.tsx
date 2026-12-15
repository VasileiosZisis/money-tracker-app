import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { adjacentMonth, formatLocalDate, formatPeriod } from "@/finance/format";
import { Action, Content, Copy, MonthStepper, SelectionSheet, usePicker } from "./native-ui";

export function TransactionDatePicker({ date, choose, today, close, allowedMonths, restrictToAllowedMonths }: {
  date: string; choose: (value: string) => void; today: string; close: () => void; allowedMonths?: readonly string[]; restrictToAllowedMonths?: boolean;
}) {
  const [month, setMonth] = useState(date.slice(0, 7));
  const { width, fontScale } = useWindowDimensions();
  const picker = usePicker();
  const grid = width >= 392 && fontScale <= 1.15;
  const months = new Set(restrictToAllowedMonths ? allowedMonths : [month, today.slice(0, 7), date.slice(0, 7), ...(allowedMonths ?? [])]);
  if (!allowedMonths) {
    for (let offset = -12; offset <= 12; offset++) months.add(adjacentMonth(month, offset));
  }
  const previous = adjacentMonth(month, -1);
  const next = adjacentMonth(month, 1);
  const [year, part] = month.split("-").map(Number);
  const dayCount = new Date(Date.UTC(year, part, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, part - 1, 1)).getUTCDay() + 6) % 7;
  return <SelectionSheet title="Transaction date" close={close}><Content>
    {months.has(today.slice(0, 7)) && <Action label="Use today" kind="text" onPress={() => choose(today)} />}
    <MonthStepper label={formatPeriod(month)}
      previous={previous !== month && months.has(previous) ? () => setMonth(previous) : undefined}
      next={next !== month && months.has(next) ? () => setMonth(next) : undefined}
      open={() => picker.open({ title: "Choose month", ordered: true, selected: month,
        options: [...months].sort().reverse().map((id) => ({ id, label: formatPeriod(id) })), choose: setMonth })} />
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
    {picker.sheet}
  </Content></SelectionSheet>;
}
