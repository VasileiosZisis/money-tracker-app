import type { InsightsData, InsightsQuery } from "../auth/account-api";
import type { HistoryView } from "./finance-context";
import { adjacentMonth, formatPeriod } from "./format";

export type DriversWindow = NonNullable<InsightsQuery["changeWindow"]>;
type Drivers = InsightsData["drivers"];
type UnusualFinding = InsightsData["unusualMonths"]["months"][number]["observations"][number];
export function driverWindowValue(value: string): DriversWindow {
  return value === "1" ? 1 : value === "6" ? 6 : 3;
}

export function driverPairOptions(months: Drivers["availableTargetMonths"], locale?: string) {
  return months.slice(0, 11).map((month) => ({
    id: month, label: formatPeriod(month, locale), detail: `Compared with ${formatPeriod(adjacentMonth(month, -1), locale)}`,
  }));
}

export function settledDriverPair(drivers: Drivers | undefined, remembered?: string) {
  if (!drivers) return remembered;
  if (drivers.window === 1) return drivers.selectedTargetMonth ?? undefined;
  return remembered && drivers.availableTargetMonths.includes(remembered) ? remembered : undefined;
}

export function unusualTransactionsFilters({ month, metric, categoryId }: UnusualFinding): HistoryView {
  switch (metric) {
    case "INCOME": return { month, type: "INCOME" };
    case "TOTAL_EXPENSES": return { month, type: "EXPENSE" };
    case "CATEGORY_EXPENSES": return { month, type: "EXPENSE", categoryId: categoryId ?? undefined };
    case "MONTHLY_RESULT": return { month };
  }
}

// Only chart geometry uses floating-point values. Labels, ordering and direction
// come from the server rows and their exact decimal strings.
export function divergingWidths(rows: readonly { change: string }[]) {
  const magnitudes = rows.map(({ change }) => Math.abs(Number(change)));
  const max = magnitudes.reduce((peak, value) => Math.max(peak, value), 0);
  return magnitudes.map((value) => max ? value / max * 100 : 0);
}

export function pairedWidths(previous: string, recent: string) {
  const values = [Number(previous), Number(recent)];
  const peak = Math.max(...values);
  return values.map((value) => peak > 0 ? value / peak * 100 : 0);
}
