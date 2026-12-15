type PlannedTransactionMetadata = {
  source: string | null;
  note: string | null;
};

type PlannedItemKind = "bill" | "income";

export function getPlannedItemLifecycleChange(
  kind: PlannedItemKind,
  formData: Pick<FormData, "get">,
) {
  const id = String(formData.get("id") ?? "");
  const currentIsActive = String(formData.get("isActive") ?? "false") === "true";
  const isActive = !currentIsActive;
  const itemLabel = kind === "bill" ? "Planned bill" : "Planned income";

  return {
    input: { id, isActive },
    successMessage: `${itemLabel} ${isActive ? "activated" : "deactivated"}.`,
  };
}

export function getGeneratedTransactionMetadata(
  plannedItem: PlannedTransactionMetadata,
  occurrenceNote?: string,
): PlannedTransactionMetadata {
  return {
    source: plannedItem.source,
    note: occurrenceNote ?? plannedItem.note,
  };
}

export function getPlanMonthlyStatus(
  month: string, localDate: string, day: number, status: "PAID" | "RECEIVED" | "SKIPPED" | null,
) {
  if (status === "PAID") return "paid";
  if (status === "RECEIVED") return "received";
  if (status === "SKIPPED") return "skipped";
  const currentMonth = localDate.slice(0, 7);
  if (month < currentMonth) return "passed";
  const scheduled = getPlanScheduledDate(month, day);
  if (scheduled < localDate) return "overdue";
  return scheduled === localDate ? "due-today" : "upcoming";
}

export function getPlanScheduledDate(month: string, day: number) {
  return `${month}-${String(day).padStart(2, "0")}`;
}

export function getPlanDefaultActualDate(month: string, localDate: string, day: number) {
  return localDate.startsWith(month + "-") ? localDate : getPlanScheduledDate(month, day);
}
