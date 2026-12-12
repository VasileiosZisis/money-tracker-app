"use server";

import { Prisma } from "@/generated/prisma/client";
import { actionError, actionSuccess, type ActionResult } from "@/lib/actions/result";
import { getUserIdOrThrow } from "@/lib/auth/session";
import { db } from "@/lib/db";
import {
  archiveCategoryRecord, categoryChanged, categoryRevision, createCategoryRecord, createSubcategoryRecord, duplicateCategory, duplicateSubcategory,
  editSubcategoryRecord, renameCategoryRecord, updateCategoryRecord, type CategoryRecordResult,
} from "@/lib/server/category-records";
import { revalidateCategoryPaths } from "@/lib/server/revalidate-category-paths";
import type { FinanceStore } from "@/lib/server/finance-mutation-store";
import { requireWebFinanceAccount, WebFinanceSetupRequired, withWebFinanceStore } from "@/lib/server/web-finance-store";
import { categoryIdSchema, createCategorySchema, renameCategorySchema, type CreateCategoryInput, type RenameCategoryInput } from "@/lib/validators/category";
import { updateCategoryDetailsSchema, type UpdateCategoryDetailsInput } from "@/lib/validators/category-details";
import { recordRevisionSchema } from "@/lib/validators/mobile-finance";
import {
  createSubcategorySchema, renameSubcategorySchema, subcategoryIdSchema, type CreateSubcategoryInput, type RenameSubcategoryInput,
} from "@/lib/validators/subcategory";

async function write(
  userId: string, operation: (store: FinanceStore) => Promise<CategoryRecordResult>,
  missing = "Category not found.", duplicate = duplicateCategory,
): Promise<ActionResult> {
  try {
    const result = await withWebFinanceStore(userId, operation);
    if (result.status === "missing") return actionError(missing);
    if (result.status === "stale") return actionError(categoryChanged);
    if (result.status === "duplicate") return actionError(result.message);
    revalidateCategoryPaths();
    return actionSuccess();
  } catch (error) {
    if (error instanceof WebFinanceSetupRequired) return actionError(error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2002" || (error.code === "P2010" && error.meta?.code === "23505"))) {
      return actionError(duplicate);
    }
    return actionError("Could not save changes. Please try again.");
  }
}

export async function listCategories() {
  const { userId } = await requireWebFinanceAccount();
  const rows = await db.category.findMany({
    where: { userId },
    include: { subcategories: { orderBy: { name: "asc" } } },
    orderBy: [{ type: "asc" }, { isArchived: "asc" }, { name: "asc" }],
  });
  return rows.map((row) => ({ ...row, revision: categoryRevision(row) }));
}

export async function createCategory(input: CreateCategoryInput) {
  const userId = await getUserIdOrThrow();
  const parsed = createCategorySchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid category input.");
  return write(userId, (store) => createCategoryRecord(store, userId, parsed.data));
}

export async function renameCategory(input: RenameCategoryInput) {
  const userId = await getUserIdOrThrow();
  const parsed = renameCategorySchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid category input.");
  return write(userId, (store) => renameCategoryRecord(store, userId, parsed.data.id, parsed.data.name));
}

export async function updateCategoryDetails(input: UpdateCategoryDetailsInput, revision?: string) {
  const userId = await getUserIdOrThrow();
  const parsed = updateCategoryDetailsSchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid category input.");
  if (revision !== undefined && !recordRevisionSchema.safeParse(revision).success) return actionError(categoryChanged);
  return write(userId, (store) => updateCategoryRecord(store, userId, parsed.data, input, revision),
    "Category not found.", "A category or subcategory with that name already exists.");
}

async function changeArchiveStatus(id: string, archived: boolean, revision?: string) {
  const userId = await getUserIdOrThrow();
  const parsed = categoryIdSchema.safeParse(id);
  if (!parsed.success) return actionError("Invalid category id.");
  if (revision !== undefined && !recordRevisionSchema.safeParse(revision).success) return actionError(categoryChanged);
  return write(userId, (store) => archiveCategoryRecord(store, userId, parsed.data, archived, revision));
}

export async function archiveCategory(id: string, revision?: string) {
  return changeArchiveStatus(id, true, revision);
}

export async function unarchiveCategory(id: string, revision?: string) {
  return changeArchiveStatus(id, false, revision);
}

export async function createSubcategory(input: CreateSubcategoryInput) {
  const userId = await getUserIdOrThrow();
  const parsed = createSubcategorySchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid subcategory input.");
  return write(userId, (store) => createSubcategoryRecord(store, userId, parsed.data.categoryId, parsed.data.name),
    "Category not found.", duplicateSubcategory);
}

export async function renameSubcategory(input: RenameSubcategoryInput) {
  const userId = await getUserIdOrThrow();
  const parsed = renameSubcategorySchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid subcategory input.");
  return write(userId, (store) => editSubcategoryRecord(store, userId, parsed.data.id, parsed.data.name),
    "Subcategory not found.", duplicateSubcategory);
}

export async function deleteSubcategory(id: string) {
  const userId = await getUserIdOrThrow();
  const parsed = subcategoryIdSchema.safeParse(id);
  if (!parsed.success) return actionError("Invalid subcategory id.");
  return write(userId, (store) => editSubcategoryRecord(store, userId, parsed.data), "Subcategory not found.");
}
