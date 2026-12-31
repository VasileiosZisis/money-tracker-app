import { normalizeImportedClassificationName } from "@/lib/categories/name-normalization";
import type { ImportPreviewConfirmationRow } from "@/lib/validators/import";

export function buildCategoryLookupKey(type: "INCOME" | "EXPENSE", name: string) {
  return `${type}:${normalizeImportedClassificationName(name).toLowerCase()}`;
}

export function buildSubcategoryLookupKey(categoryId: string, name: string) {
  return `${categoryId}:${normalizeImportedClassificationName(name).toLowerCase()}`;
}

export function collectRequiredCategoryResolutions(rows: ImportPreviewConfirmationRow[]) {
  const required = new Map<string, { key: string; type: "INCOME" | "EXPENSE"; sourceName: string; rowNumbers: number[] }>();
  for (const row of rows) {
    const key = row.categoryResolutionKey;
    if (!key) continue;
    const existing = required.get(key);
    if (existing) existing.rowNumbers.push(row.rowNumber);
    else required.set(key, { key, type: row.type, sourceName: row.categoryName, rowNumbers: [row.rowNumber] });
  }
  return required;
}
