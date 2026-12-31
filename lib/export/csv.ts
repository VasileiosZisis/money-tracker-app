import { getUserIdOrThrow } from "@/lib/auth/session";
import { getMonthRange } from "@/lib/dates/month";
import { db } from "@/lib/db";
import { csvRowsForMonth } from "./queries";

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }

  return value;
}

export const csvHeader = "localDate,type,category,subcategory,amount,source,note";

export type ExportCsvRow = {
  localDate: string; type: string; categoryName: string; subcategoryName: string | null;
  amount: string; source: string | null; note: string | null;
};

export function serializeCsvRow(row: ExportCsvRow) {
  return [row.localDate, row.type, row.categoryName, row.subcategoryName ?? "", row.amount, row.source ?? "", row.note ?? ""]
    .map(escapeCsvField).join(",");
}

export async function buildCsvForMonth(month: string): Promise<string> {
  const userId = await getUserIdOrThrow();

  if (!MONTH_REGEX.test(month)) {
    throw new Error("Invalid month format. Expected YYYY-MM.");
  }

  const { start, endExclusive } = getMonthRange(month);

  const transactions = await db.$queryRawUnsafe<ExportCsvRow[]>(csvRowsForMonth, userId, start, endExclusive);
  return [csvHeader, ...transactions.map(serializeCsvRow)].join("\n");
}
