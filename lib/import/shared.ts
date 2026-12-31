export const maxImportRows = 10_000;
export const importRowLimitMessage = "Import up to 10,000 rows at a time. Split this CSV into smaller files.";

export function isCsvImportFile(name: string, type: string) {
  const mimeType = type.toLowerCase();
  return name.trim().toLowerCase().endsWith(".csv") || mimeType.includes("csv") || mimeType.includes("comma-separated-values");
}

export const importPreviewFieldNames = [
  "localDate",
  "type",
  "category",
  "subcategory",
  "amount",
  "source",
  "note",
] as const;

export const importRequiredFieldNames = [
  "localDate",
  "type",
  "category",
  "amount",
] as const;

export type ImportPreviewFieldName = (typeof importPreviewFieldNames)[number];
export type ImportRequiredFieldName = (typeof importRequiredFieldNames)[number];
export type ImportColumnMapping = Partial<Record<ImportPreviewFieldName, number>>;
