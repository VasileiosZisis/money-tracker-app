import { positiveAmount } from "./preview-model";

export const required = ["localDate", "type", "category", "amount"] as const;
export const optional = ["subcategory", "source", "note"] as const;
export const sampleColumns = ["Day", "Direction", "Bucket", "USD", "Subtotal", "Tag", "Merchant", "Memo"] as const;
export const suggested: Record<string, string> = { localDate: "Day", type: "Direction", category: "Bucket", amount: "USD",
  subcategory: "Tag", source: "Merchant", note: "Memo" };
const sample: Record<string, string>[] = [
  { Day: "2026-12-09", Direction: "Expense", Bucket: "Market food", USD: "24.50", Subtotal: "23.00",
    Tag: "Produce", Merchant: "Market annex", Memo: "Fictional imported groceries" },
  { Day: "27/99/2026", Direction: "Expense", Bucket: "Market food", USD: "12.00", Subtotal: "11.00", Tag: "Produce" },
];

export function checkSampleMapping(columns: Record<string, string>) {
  const mapped = Object.values(columns).filter(Boolean);
  return required.every((id) => columns[id]) && mapped.length === new Set(mapped).size;
}

export function previewSampleRows(columns: Record<string, string>) {
  return sample.map((row, index) => {
    const field = (id: string) => row[columns[id]] ?? "";
    const date = field("localDate");
    const amount = positiveAmount(field("amount"));
    const type = field("type");
    const inputCategory = field("category");
    const instant = new Date(date + "T00:00:00Z");
    const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(instant.getTime()) &&
      instant.toISOString().slice(0, 10) === date;
    const issues = [
      !dateValid && `“${date || "Blank"}” is not a valid date.`,
      !amount && "Enter a positive amount.",
      type !== "Expense" && "This sample imports expenses.",
      !inputCategory && "The source category is blank.",
    ].filter(Boolean);
    return { row: index + 2, type: "Expense" as const, date, amount, inputCategory, inputSubcategory: field("subcategory"),
      source: field("source") || undefined, note: field("note") || undefined, issues };
  });
}
