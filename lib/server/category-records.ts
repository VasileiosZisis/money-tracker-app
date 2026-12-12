import "server-only";

import { buildClassificationNameLookupKey, normalizeClassificationName } from "@/lib/categories/name-normalization";
import type { UpdateCategoryDetailsInput } from "@/lib/validators/category-details";
import type { CreateCategoryInput } from "@/lib/validators/category";
import { financialRecordId, recordRevision, type FinanceStore } from "./finance-mutation-store";

export const categoryChanged = "The category changed while you were editing it. Refresh and try again.";
export const duplicateCategory = "A category with this name and type already exists.";
export const duplicateSubcategory = "A subcategory with this name already exists in this category.";

type Subcategory = { id: string; name: string };
type CategoryRow = {
  id: string; name: string; type: "INCOME" | "EXPENSE"; isArchived: boolean; updatedAt: Date | string;
  subcategories: (Subcategory & { updatedAt: string })[];
};
export type CategoryRecordResult =
  | { status: "saved"; id: string }
  | { status: "missing" | "stale" }
  | { status: "duplicate"; message: string };

export function categoryRevision(row: Omit<CategoryRow, "subcategories"> & {
  subcategories: (Subcategory & { updatedAt: string | Date })[];
}) {
  return recordRevision([row.id, row.name, row.type, row.isArchived, new Date(row.updatedAt).toISOString(),
    row.subcategories.toSorted((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      .map((item) => [item.id, item.name, new Date(item.updatedAt).toISOString()])]);
}

export async function readOwnedCategoryDetail(store: FinanceStore, userId: string, id: string) {
  const { rows: [row] } = await store.query<CategoryRow>("readOwnedCategoryDetail", [userId, id]);
  if (!row) return undefined;
  return {
    id: row.id, name: row.name, type: row.type, isArchived: row.isArchived,
    subcategories: row.subcategories.map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    revision: categoryRevision(row),
  };
}

async function categoryNameExists(store: FinanceStore, userId: string, type: CategoryRow["type"], name: string, except?: string) {
  const key = buildClassificationNameLookupKey(name);
  const { rows } = await store.query<Subcategory>("readOwnedCategoryNames", [userId, type]);
  return rows.some((item) => item.id !== except && buildClassificationNameLookupKey(item.name) === key);
}

function subcategoryNameExists(rows: Subcategory[], name: string, except?: string) {
  const key = buildClassificationNameLookupKey(name);
  return rows.some((item) => item.id !== except && buildClassificationNameLookupKey(item.name) === key);
}

async function writeSubcategories(
  store: FinanceStore, userId: string, id: string, statement: "insertOwnedSubcategories" | "renameOwnedSubcategories",
  rows: Subcategory[],
) {
  if (!rows.length) return;
  if ((await store.query(statement, [id, userId, JSON.stringify(rows)])).rowCount !== rows.length) {
    throw new Error("Unexpected subcategory write count");
  }
}

function newSubcategories(names: string[]) {
  return names.map((name) => ({ id: financialRecordId(), name }));
}

export async function createCategoryRecord(
  store: FinanceStore, userId: string, input: { name: string; type: CreateCategoryInput["type"]; subcategoryNames?: string[] },
): Promise<CategoryRecordResult> {
  if (await categoryNameExists(store, userId, input.type, input.name)) {
    return { status: "duplicate", message: duplicateCategory };
  }
  const id = financialRecordId();
  if ((await store.query("insertOwnedCategory", [id, userId, input.name, input.type])).rowCount !== 1) {
    throw new Error("Unexpected category create count");
  }
  await writeSubcategories(store, userId, id, "insertOwnedSubcategories", newSubcategories(input.subcategoryNames ?? []));
  return { status: "saved", id };
}

export async function updateCategoryRecord(
  store: FinanceStore, userId: string, input: UpdateCategoryDetailsInput, raw: UpdateCategoryDetailsInput, revision?: string,
): Promise<CategoryRecordResult> {
  const category = await readOwnedCategoryDetail(store, userId, input.id);
  if (!category) return { status: "missing" };
  if (revision && revision !== category.revision) return { status: "stale" };
  const submittedIds = new Set([...input.existingSubcategories.map(({ id }) => id), ...input.deletedSubcategoryIds]);
  if (submittedIds.size !== category.subcategories.length || category.subcategories.some(({ id }) => !submittedIds.has(id))) {
    return { status: "stale" };
  }
  const name = raw.name === category.name ? category.name : input.name;
  if (name !== category.name && await categoryNameExists(store, userId, category.type, name, category.id)) {
    return { status: "duplicate", message: duplicateCategory };
  }
  const persisted = new Map(category.subcategories.map((item) => [item.id, item.name]));
  const submitted = new Map(raw.existingSubcategories.map((item) => [item.id, item.name]));
  const renames = input.existingSubcategories.filter((item) => submitted.get(item.id) !== persisted.get(item.id));
  const changedNames = new Map(renames.map((item) => [item.id, item.name]));
  const finalNames = input.existingSubcategories.map(({ id }) => changedNames.get(id) ?? persisted.get(id)!);
  finalNames.push(...input.newSubcategoryNames);
  if (new Set(finalNames.map(buildClassificationNameLookupKey)).size !== finalNames.length) {
    return { status: "duplicate", message: duplicateSubcategory };
  }
  const deleted = input.deletedSubcategoryIds;
  if (deleted.length && (await store.query("deleteOwnedSubcategories", [category.id, userId, deleted])).rowCount !== deleted.length) {
    throw new Error("Unexpected subcategory delete count");
  }
  // Release all old names before assigning final names so swaps stay atomic.
  await writeSubcategories(store, userId, category.id, "renameOwnedSubcategories",
    renames.map(({ id }) => ({ id, name: `__category_edit_${financialRecordId()}` })));
  if (name !== category.name && (await store.query("renameOwnedCategory", [category.id, userId, name])).rowCount !== 1) {
    throw new Error("Unexpected category rename count");
  }
  await writeSubcategories(store, userId, category.id, "renameOwnedSubcategories", renames);
  await writeSubcategories(store, userId, category.id, "insertOwnedSubcategories", newSubcategories(input.newSubcategoryNames));
  return { status: "saved", id: category.id };
}

export async function patchCategoryRecord(store: FinanceStore, userId: string, id: string, patch: {
  revision: string; name?: string; renamed: Subcategory[]; added: string[]; removed: string[];
}): Promise<CategoryRecordResult> {
  const category = await readOwnedCategoryDetail(store, userId, id);
  if (!category) return { status: "missing" };
  if (category.revision !== patch.revision) return { status: "stale" };
  const currentIds = new Set(category.subcategories.map((item) => item.id));
  if (patch.renamed.some((item) => !currentIds.has(item.id)) || patch.removed.some((id) => !currentIds.has(id))) {
    return { status: "stale" };
  }
  const names = new Map(patch.renamed.map((item) => [item.id, item.name]));
  const removed = new Set(patch.removed);
  const existing = category.subcategories.filter((item) => !removed.has(item.id));
  const raw = {
    id, name: patch.name ?? category.name, deletedSubcategoryIds: patch.removed, newSubcategoryNames: patch.added,
    existingSubcategories: existing.map((item) => ({ id: item.id, name: names.get(item.id) ?? item.name })),
  };
  return updateCategoryRecord(store, userId, {
    ...raw, name: normalizeClassificationName(raw.name),
    existingSubcategories: raw.existingSubcategories.map((item) => ({ id: item.id, name: normalizeClassificationName(item.name) })),
  }, raw, patch.revision);
}

export async function archiveCategoryRecord(store: FinanceStore, userId: string, id: string, archived: boolean, revision?: string) {
  const category = await readOwnedCategoryDetail(store, userId, id);
  if (!category) return { status: "missing" as const };
  if (revision && revision !== category.revision) return { status: "stale" as const };
  if (category.isArchived !== archived && (await store.query("setOwnedCategoryArchived", [id, userId, String(archived)])).rowCount !== 1) {
    throw new Error("Unexpected category lifecycle count");
  }
  return { status: "saved" as const, id };
}

export async function renameCategoryRecord(store: FinanceStore, userId: string, id: string, name: string): Promise<CategoryRecordResult> {
  const category = await readOwnedCategoryDetail(store, userId, id);
  if (!category) return { status: "missing" };
  if (await categoryNameExists(store, userId, category.type, name, id)) {
    return { status: "duplicate", message: duplicateCategory };
  }
  if ((await store.query("renameOwnedCategory", [id, userId, name])).rowCount !== 1) throw new Error("Unexpected category rename count");
  return { status: "saved", id };
}

export async function createSubcategoryRecord(store: FinanceStore, userId: string, categoryId: string, name: string): Promise<CategoryRecordResult> {
  const category = await readOwnedCategoryDetail(store, userId, categoryId);
  if (!category) return { status: "missing" };
  if (subcategoryNameExists(category.subcategories, name)) return { status: "duplicate", message: duplicateSubcategory };
  const rows = newSubcategories([name]);
  await writeSubcategories(store, userId, categoryId, "insertOwnedSubcategories", rows);
  return { status: "saved", id: rows[0].id };
}

export async function editSubcategoryRecord(store: FinanceStore, userId: string, id: string, name?: string): Promise<CategoryRecordResult> {
  const { rows: [parent] } = await store.query<{ categoryId: string }>("readOwnedSubcategoryParent", [userId, id]);
  if (!parent) return { status: "missing" };
  if (name === undefined) {
    if ((await store.query("deleteOwnedSubcategories", [parent.categoryId, userId, [id]])).rowCount !== 1) {
      throw new Error("Unexpected subcategory delete count");
    }
  } else {
    const category = await readOwnedCategoryDetail(store, userId, parent.categoryId);
    if (!category) return { status: "missing" };
    if (subcategoryNameExists(category.subcategories, name, id)) return { status: "duplicate", message: duplicateSubcategory };
    await writeSubcategories(store, userId, parent.categoryId, "renameOwnedSubcategories", [{ id, name }]);
  }
  return { status: "saved", id };
}
