import { revalidatePath } from "next/cache";

import { TransactionType } from "@/generated/prisma/enums";
import {
  actionError,
  actionSuccessWithData,
  getActionErrorMessage,
  type ActionResultWithData,
} from "@/lib/actions/result";
import { normalizeImportedClassificationName } from "@/lib/categories/name-normalization";
import { db } from "@/lib/db";
import { lockWebFinanceWrites } from "@/lib/server/web-finance-store";
import { buildImportPreview, createImportPreviewToken, type ImportPreviewResult } from "@/lib/import";
import {
  confirmImportSchema,
  importColumnMappingSchema,
  type ConfirmImportInput,
  type ImportPreviewConfirmationRow,
} from "@/lib/validators/import";
import { transactionInputSchema } from "@/lib/validators/transaction";

export type ImportPreviewActionResult = ActionResultWithData<ImportPreviewResult>;

export type ConfirmImportResult = ActionResultWithData<{
  importedCount: number;
  skippedDuplicateCount: number;
  createdCategoryCount: number;
  createdSubcategoryCount: number;
}>;

function buildCategoryLookupKey(type: TransactionType, categoryName: string) {
  const normalizedName = normalizeImportedClassificationName(categoryName);
  return `${type}:${normalizedName.toLowerCase()}`;
}

function buildSubcategoryLookupKey(categoryId: string, subcategoryName: string) {
  const normalizedName = normalizeImportedClassificationName(subcategoryName);
  return `${categoryId}:${normalizedName.toLowerCase()}`;
}

function buildDuplicateRowKey(row: {
  type: TransactionType;
  localDate: string;
  amount: { toFixed: (digits: number) => string };
  categoryId: string;
  subcategoryId?: string | null;
  source?: string | null;
  note?: string | null;
}) {
  return [
    row.type,
    row.localDate,
    row.amount.toFixed(2),
    row.categoryId,
    row.subcategoryId ?? "",
    row.source ?? "",
    row.note ?? "",
  ].join("|");
}

function assertCsvFile(file: FormDataEntryValue | null) {
  if (!(file instanceof File)) {
    throw new Error("Choose a CSV file to import.");
  }

  if (file.size === 0) {
    throw new Error("The selected CSV file is empty.");
  }

  const fileName = file.name.trim();
  const lowerFileName = fileName.toLowerCase();
  const lowerMimeType = file.type.toLowerCase();

  if (
    !lowerFileName.endsWith(".csv") &&
    !lowerMimeType.includes("csv") &&
    !lowerMimeType.includes("comma-separated-values")
  ) {
    throw new Error("Only CSV files are supported right now.");
  }

  return file;
}

function parseColumnMapping(formData: FormData) {
  const rawMapping = formData.get("columnMapping");

  if (rawMapping === null) {
    return undefined;
  }

  if (typeof rawMapping !== "string") {
    throw new Error("Column mapping must be submitted as JSON.");
  }

  if (rawMapping.trim().length === 0) {
    return undefined;
  }

  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(rawMapping);
  } catch {
    throw new Error("Column mapping must be valid JSON.");
  }

  const parsedMapping = importColumnMappingSchema.safeParse(parsedJson);

  if (!parsedMapping.success) {
    throw new Error(parsedMapping.error.issues[0]?.message ?? "Invalid column mapping.");
  }

  return parsedMapping.data;
}

function collectRequiredCategoryResolutions(rows: ImportPreviewConfirmationRow[]) {
  const resolutionMap = new Map<
    string,
    {
      key: string;
      type: TransactionType;
      sourceName: string;
      rowNumbers: number[];
    }
  >();

  for (const row of rows) {
    if (!row.categoryResolutionKey) {
      continue;
    }

    const existing = resolutionMap.get(row.categoryResolutionKey);

    if (existing) {
      existing.rowNumbers.push(row.rowNumber);
      continue;
    }

    resolutionMap.set(row.categoryResolutionKey, {
      key: row.categoryResolutionKey,
      type: row.type,
      sourceName: row.categoryName,
      rowNumbers: [row.rowNumber],
    });
  }

  return resolutionMap;
}

function revalidateImportPaths() {
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/insights");
  revalidatePath("/settings");
}

export async function previewImportForUser(
  userId: string,
  formData: FormData,
): Promise<ImportPreviewActionResult> {
  try {
    const file = assertCsvFile(formData.get("file"));
    const columnMapping = parseColumnMapping(formData);
    const categories = await db.category.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        type: true,
        isArchived: true,
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });

    const csvText = await file.text();
    const preview = buildImportPreview({
      fileName: file.name,
      csvText,
      categories,
      columnMapping,
    });

    return actionSuccessWithData(preview);
  } catch (error) {
    return actionError(getActionErrorMessage(error, "Could not parse the CSV file."));
  }
}

export async function confirmImportForUser(
  userId: string,
  input: ConfirmImportInput,
): Promise<ConfirmImportResult> {
  const parsed = confirmImportSchema.safeParse(input);

  if (!parsed.success) {
    return actionError(
      parsed.error.issues[0]?.message ?? "Invalid import confirmation payload.",
    );
  }

  const expectedToken = createImportPreviewToken({
    previewGeneratedAt: parsed.data.previewGeneratedAt,
    rows: parsed.data.rows,
  });

  if (expectedToken !== parsed.data.confirmationToken) {
    return actionError("Import preview is out of date. Re-upload the CSV and confirm again.");
  }

  const previewStartedAt = new Date(parsed.data.previewGeneratedAt);

  if (Number.isNaN(previewStartedAt.getTime())) {
    return actionError("Import preview timestamp is invalid.");
  }

  const requiredResolutions = collectRequiredCategoryResolutions(parsed.data.rows);
  const providedResolutionMap = new Map(
    parsed.data.categoryResolutions.map((resolution) => [resolution.key, resolution]),
  );

  if (providedResolutionMap.size !== parsed.data.categoryResolutions.length) {
    return actionError("Import confirmation includes duplicate category mappings.");
  }

  for (const requiredResolution of requiredResolutions.values()) {
    if (!providedResolutionMap.has(requiredResolution.key)) {
      return actionError(
        `Category mapping is still required for "${requiredResolution.sourceName}".`,
      );
    }
  }

  for (const providedResolution of parsed.data.categoryResolutions) {
    if (!requiredResolutions.has(providedResolution.key)) {
      return actionError("Import confirmation includes an unexpected category mapping.");
    }
  }

  try {
    const result = await db.$transaction(async (transaction) => {
      await lockWebFinanceWrites(transaction, userId);
      const categories = await transaction.category.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          type: true,
          isArchived: true,
        },
      });

      const categoriesById = new Map(categories.map((category) => [category.id, category]));
      const categoriesByLookupKey = new Map(
        categories.map((category) => [buildCategoryLookupKey(category.type, category.name), category]),
      );
      const subcategories = await transaction.subcategory.findMany({
        where: {
          category: {
            userId,
          },
        },
        select: {
          id: true,
          name: true,
          categoryId: true,
        },
      });
      const subcategoriesByLookupKey = new Map(
        subcategories.map((subcategory) => [buildSubcategoryLookupKey(subcategory.categoryId, subcategory.name), subcategory]),
      );

      const resolvedCategoryIds = new Map<string, string>();
      let createdCategoryCount = 0;
      let createdSubcategoryCount = 0;

      for (const requiredResolution of requiredResolutions.values()) {
        const resolution = providedResolutionMap.get(requiredResolution.key);

        if (!resolution) {
          throw new Error(`Category mapping is still required for "${requiredResolution.sourceName}".`);
        }

        if (resolution.action === "map") {
          const category = categoriesById.get(resolution.categoryId!);

          if (!category) {
            throw new Error("Selected category could not be found.");
          }

          if (category.type !== requiredResolution.type) {
            throw new Error(
              `Category "${category.name}" does not match ${requiredResolution.type.toLowerCase()} rows.`,
            );
          }

          resolvedCategoryIds.set(requiredResolution.key, category.id);
          continue;
        }

        const categoryName = normalizeImportedClassificationName(
          resolution.createName ?? requiredResolution.sourceName,
        );
        const lookupKey = buildCategoryLookupKey(requiredResolution.type, categoryName);
        const existingCategory = categoriesByLookupKey.get(lookupKey);

        if (existingCategory) {
          resolvedCategoryIds.set(requiredResolution.key, existingCategory.id);
          continue;
        }

        const createdCategory = await transaction.category.create({
          data: {
            userId,
            name: categoryName,
            type: requiredResolution.type,
          },
          select: {
            id: true,
            name: true,
            type: true,
            isArchived: true,
          },
        });

        createdCategoryCount += 1;
        categoriesById.set(createdCategory.id, createdCategory);
        categoriesByLookupKey.set(
          buildCategoryLookupKey(createdCategory.type, createdCategory.name),
          createdCategory,
        );
        resolvedCategoryIds.set(requiredResolution.key, createdCategory.id);
      }

      const validatedRows = [];

      for (const row of parsed.data.rows) {
        const categoryId =
          row.resolvedCategoryId ??
          (row.categoryResolutionKey ? resolvedCategoryIds.get(row.categoryResolutionKey) : undefined);

        if (!categoryId) {
          throw new Error(`Row ${row.rowNumber} is missing a category mapping.`);
        }

        const category = categoriesById.get(categoryId);

        if (!category) {
          throw new Error(`Row ${row.rowNumber} references a category that is no longer available.`);
        }

        if (category.type !== row.type) {
          throw new Error(`Row ${row.rowNumber} category type does not match the transaction type.`);
        }

        const transactionInput = transactionInputSchema.safeParse({
          type: row.type,
          amount: row.amount,
          localDate: row.localDate,
          categoryId,
          subcategoryId: undefined,
          source: row.source,
          note: row.note,
        });

        if (!transactionInput.success) {
          throw new Error(
            transactionInput.error.issues[0]?.message ?? `Row ${row.rowNumber} is invalid.`,
          );
        }

        let subcategoryId: string | null = null;

        if (row.subcategoryName) {
          const normalizedSubcategoryName = normalizeImportedClassificationName(
            row.subcategoryName,
          );
          const subcategoryLookupKey = buildSubcategoryLookupKey(categoryId, normalizedSubcategoryName);
          const existingSubcategory = subcategoriesByLookupKey.get(subcategoryLookupKey);

          if (existingSubcategory) {
            subcategoryId = existingSubcategory.id;
          } else {
            const createdSubcategory = await transaction.subcategory.create({
              data: {
                categoryId,
                name: normalizedSubcategoryName,
              },
              select: {
                id: true,
                name: true,
                categoryId: true,
              },
            });

            subcategoriesByLookupKey.set(buildSubcategoryLookupKey(createdSubcategory.categoryId, createdSubcategory.name), createdSubcategory);
            createdSubcategoryCount += 1;
            subcategoryId = createdSubcategory.id;
          }
        }

        validatedRows.push({
          rowNumber: row.rowNumber,
          type: transactionInput.data.type,
          amount: transactionInput.data.amount,
          localDate: transactionInput.data.localDate,
          categoryId: transactionInput.data.categoryId,
          subcategoryId,
          source: transactionInput.data.source,
          note: transactionInput.data.note,
        });
      }

      const importedLocalDates = [...new Set(validatedRows.map((row) => row.localDate))];
      const recentRows =
        importedLocalDates.length === 0
          ? []
          : await transaction.transaction.findMany({
              where: {
                userId,
                createdAt: {
                  gte: previewStartedAt,
                },
                localDate: {
                  in: importedLocalDates,
                },
              },
              select: {
                type: true,
                amount: true,
                localDate: true,
                categoryId: true,
                subcategoryId: true,
                source: true,
                note: true,
              },
            });

      const payloadKeys = new Set(validatedRows.map((row) => buildDuplicateRowKey(row)));
      const existingDuplicateCounts = recentRows.reduce<Map<string, number>>((counts, row) => {
        const duplicateKey = buildDuplicateRowKey(row);

        if (!payloadKeys.has(duplicateKey)) {
          return counts;
        }

        counts.set(duplicateKey, (counts.get(duplicateKey) ?? 0) + 1);
        return counts;
      }, new Map());

      const createData = [];
      let skippedDuplicateCount = 0;

      for (const row of validatedRows) {
        const duplicateKey = buildDuplicateRowKey(row);
        const existingCount = existingDuplicateCounts.get(duplicateKey) ?? 0;

        if (existingCount > 0) {
          existingDuplicateCounts.set(duplicateKey, existingCount - 1);
          skippedDuplicateCount += 1;
          continue;
        }

        createData.push({
          userId,
          type: row.type,
          amount: row.amount,
          localDate: row.localDate,
          categoryId: row.categoryId,
          subcategoryId: row.subcategoryId,
          source: row.source ?? null,
          note: row.note ?? null,
        });
      }

      if (createData.length > 0) {
        await transaction.transaction.createMany({
          data: createData,
        });
      }

      return {
        importedCount: createData.length,
        skippedDuplicateCount,
        createdCategoryCount,
        createdSubcategoryCount,
      };
    });

    revalidateImportPaths();

    return actionSuccessWithData(result);
  } catch (error) {
    return actionError(getActionErrorMessage(error, "Could not finish the import."));
  }
}
