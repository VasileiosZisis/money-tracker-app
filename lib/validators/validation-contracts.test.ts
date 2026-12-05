import assert from "node:assert/strict";
import { test } from "node:test";

import { demoSnapshotSchema } from "./demo";
import { createCategorySchema } from "./category";
import { maxNewSubcategoriesPerEdit, updateCategoryDetailsSchema } from "./category-details";
import { confirmImportSchema } from "./import";
import { balanceAdjustmentAmountSchema } from "./balance-adjustment";
import { togglePlannedBillActiveSchema } from "./planned-bill";
import { togglePlannedIncomeActiveSchema } from "./planned-income";
import { mobileTransactionInputSchema, transactionInputSchema } from "./transaction";
import { parseCsvText } from "@/lib/import/csv";
import { importRowLimitMessage, maxImportRows } from "@/lib/import/shared";

const categoryId = "caaaaaaaaaaaaaaaaaaaaaaaa";

function assertLimit(schema: { safeParse: (input: unknown) => { success: boolean } },
  base: object, key: string, maximum: number) {
  const oversized = Array(maximum + 1);
  Object.defineProperty(oversized, "0", {
    get: () => assert.fail("A schema inspected an element before enforcing the count"),
  });
  assert.equal(schema.safeParse({ ...base, [key]: oversized }).success, false);
}

test("category item caps run before filtering and preserve blanks and valid names", () => {
  const category = { name: "food", type: "EXPENSE" };
  const tenNames = Array.from({ length: 10 }, (_, index) => "item " + index);
  assert.equal(createCategorySchema.parse({ ...category, subcategoryNames: [" ", ...tenNames] }).subcategoryNames?.length, 10);
  assert.equal(createCategorySchema.safeParse({ ...category, subcategoryNames: [...tenNames, "one more"] }).success, false);
  assertLimit(createCategorySchema, category, "subcategoryNames", 100);

  const details = { id: categoryId, name: "Food", existingSubcategories: [], newSubcategoryNames: [], deletedSubcategoryIds: [] };
  assertLimit(updateCategoryDetailsSchema, details, "existingSubcategories", 40_000);
  assertLimit(updateCategoryDetailsSchema, details, "deletedSubcategoryIds", 40_000);
  assertLimit(updateCategoryDetailsSchema, details, "newSubcategoryNames", maxNewSubcategoriesPerEdit);
  const names = Array.from({ length: maxNewSubcategoriesPerEdit }, (_, index) => "item " + index);
  assert.equal(updateCategoryDetailsSchema.parse({ ...details, newSubcategoryNames: names }).newSubcategoryNames.length, names.length);
  const existing = [...names, "item extra"].map((name, index) => ({
    id: "c" + String(index).padStart(24, "0"), name,
  }));
  assert.equal(updateCategoryDetailsSchema.parse({ ...details, existingSubcategories: existing }).existingSubcategories.length, existing.length);
});

test("CSV counts nonblank data records and bounds confirmation before row and mapping validation", () => {
  const csv = "date,type,category,amount\r\n" + "\r\n2026-12-01,EXPENSE,Food,1.00\r\n".repeat(maxImportRows);
  const parsed = parseCsvText(csv);
  assert.equal(parsed.rows.length, maxImportRows);
  assert.equal(parsed.rows[0]?.rowNumber, 3);
  assert.throws(() => parseCsvText(csv + "2026-12-01,EXPENSE,Food,1.00"), { message: importRowLimitMessage });

  const row = { rowNumber: 2, localDate: "2026-12-01", type: "EXPENSE", categoryName: "Food", amount: "1.00" };
  const confirmation = { previewGeneratedAt: "2026-12-01T00:00:00Z", confirmationToken: "fixture", rows: [row] };
  const result = confirmImportSchema.parse({ ...confirmation, rows: Array(maxImportRows).fill(row) });
  assert.equal(result.rows.length, maxImportRows);
  assert.deepEqual(result.categoryResolutions, []);
  assertLimit(confirmImportSchema, confirmation, "rows", maxImportRows);
  assertLimit(confirmImportSchema, confirmation, "categoryResolutions", maxImportRows);
});

test("the public demo rejects excess snapshot items before interpreting them", () => {
  assertLimit(demoSnapshotSchema, { version: 1, occurrences: [] }, "transactions", 500);
});

test("web and mobile keep their money, nullable field and error contracts", () => {
  const input = { type: "EXPENSE", localDate: "2026-12-01", categoryId, note: " note ", source: " " };
  assert.equal(transactionInputSchema.parse({ ...input, amount: 12.3 }).amount.toFixed(2), "12.30");
  assert.equal(mobileTransactionInputSchema.safeParse({ ...input, amount: 12.3 }).success, false);
  const expense = mobileTransactionInputSchema.parse({ ...input, amount: " 999999999999.99 ", subcategoryId: null });
  assert.equal(expense.amount.toFixed(2), "999999999999.99");
  assert.equal(expense.subcategoryId, undefined);
  assert.equal(expense.source, undefined);
  assert.equal(expense.note, "note");
  assert.equal(mobileTransactionInputSchema.safeParse({ ...input, amount: "1000000000000.00" }).success, false);
  assert.equal(mobileTransactionInputSchema.safeParse({ ...input, amount: "1", userId: categoryId }).success, false);

  for (const schema of [togglePlannedBillActiveSchema, togglePlannedIncomeActiveSchema]) {
    assert.equal(schema.safeParse({ id: categoryId }).error?.issues[0]?.message, "Active status is required.");
    assert.equal(schema.safeParse({ id: categoryId, isActive: "true" }).error?.issues[0]?.message, "Active status must be a boolean.");
  }
  assert.equal(balanceAdjustmentAmountSchema.safeParse(undefined).error?.issues[0]?.message, "Amount is required.");
  assert.equal(balanceAdjustmentAmountSchema.safeParse(1).error?.issues[0]?.message, "Amount must be a decimal string.");
});
