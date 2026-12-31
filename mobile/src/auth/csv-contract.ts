export const csvFields = ["localDate", "type", "category", "subcategory", "amount", "source", "note"] as const;
export type CsvField = typeof csvFields[number];
export type CsvMapping = Partial<Record<CsvField, number>>;
export type CsvPreviewInput = { draftId: string; fileName: string; mimeType: string; mapping: CsvMapping };
export type CsvReviewInput = CsvPreviewInput & { previewAt: string; previewToken: string };
export type CsvConfirmInput = CsvReviewInput & { reviewToken: string };
export type CsvDecision = { key: string; action: "map"; categoryId: string } | { key: string; action: "create"; createName: string };
type CsvType = "INCOME" | "EXPENSE";

export type CsvPreview = { previewAt: string; previewToken: string;
  summary: { totalRows: number; readyRows: number; validRows: number; invalidRows: number; categoriesToResolve: number };
  detectedColumns: { index: number; header: string }[]; appliedColumnMapping: CsvMapping; missingRequiredFields: CsvField[];
  categoryOptions: { id: string; type: CsvType; name: string; isArchived: boolean }[];
  categoriesToResolve: { key: string; type: CsvType; sourceName: string; canCreateFromSource: boolean; rowNumbers: number[] }[];
  rows: { rowNumber: number; raw: Record<CsvField, string>; status: "ready" | "invalid" | "needs_category_resolution";
    errors: { field: CsvField | "row"; message: string }[]; resolvedCategoryName: string | null; resolvedCategoryIsArchived: boolean }[];
};

export type CsvFinalReview = { reviewToken: string; rowCount: number;
  categories: { name: string; type: CsvType }[]; subcategories: { name: string; categoryName: string }[] };

export type CsvRecorded = { status: "recorded"; importedCount: number; skippedDuplicateCount: number;
  createdCategoryCount: number; createdSubcategoryCount: number; importedMonth: string | null };
export type CsvOutcome = CsvRecorded | { status: "closed" };
