const assert = require("node:assert/strict");
const test = require("node:test");

const { fitsFormViewport, revealFieldOffset } = require("../src/components/form-scroll-position.ts");
const { revalidateAdjustmentField, validateAdjustmentDraft } = require("../src/finance/adjustment-draft.ts");
const { validateCustomBalanceRange } = require("../src/finance/balance-range-draft.ts");
const { emptyExpense, expenseErrorsAfterEdit, prepareExpense } = require("../src/finance/expense-draft.ts");

test("focused form fields scroll only as far as the visible viewport requires", () => {
  assert.equal(revealFieldOffset(0, 0, 500, 94), 0);
  assert.equal(revealFieldOffset(300, 240, 352, 94), 300);
  assert.equal(revealFieldOffset(300, 180, 445, 94), 369);
  assert.equal(revealFieldOffset(369, 180, 340, 64), 330);
  assert.equal(revealFieldOffset(0, 90, 8, 120), 0);
  assert.equal(revealFieldOffset(350, 90, 410, 120), 400);
  assert.equal(fitsFormViewport(105, 110), false);
  assert.equal(fitsFormViewport(48, 110), true);
  assert.equal(revealFieldOffset(350, 110, 447, 48), 395);
});

test("correcting an adjustment clears only that error and invalid partial edits keep feedback", () => {
  const month = "2026-12";
  const draft = { amount: "0.00", effectiveMonth: month, note: "" };
  const errors = validateAdjustmentDraft(draft, month);
  assert.match(errors.amount, /Enter a positive amount/);
  assert.match(errors.effectiveMonth, /completed month/);
  assert.strictEqual(revalidateAdjustmentField(errors, "amount", "2.", month), errors);
  assert.strictEqual(revalidateAdjustmentField(errors, "note", "Updated", month), errors);

  const corrected = revalidateAdjustmentField(errors, "amount", "2.50", month);
  assert.deepEqual(corrected, { effectiveMonth: errors.effectiveMonth });
  assert.deepEqual(revalidateAdjustmentField(corrected, "effectiveMonth", "2026-11", month), {});
  assert.deepEqual(revalidateAdjustmentField({ amount: "Server rejected this amount." }, "amount", "999999999999.99", month), {});
});

test("custom range feedback identifies each invalid field and follows a correction", () => {
  const invalid = validateCustomBalanceRange("2026-1", "2026-12", "2026-11", "Months");
  assert.match(invalid.start, /start month as YYYY-MM/);
  assert.match(invalid.end, /end month that has finished/);
  assert.deepEqual(validateCustomBalanceRange("2026-08", "2026-12", "2026-11", "Months"), { start: undefined, end: invalid.end });
  assert.match(validateCustomBalanceRange("2026-08", "2026-05", "2026-11", "Months").end, /start must be before/);
  assert.deepEqual(validateCustomBalanceRange("2024", "2025", "2025", "Years"), { start: undefined, end: undefined });
});

test("editing a transaction amount clears corrected local and server errors independently of classification", () => {
  const { errors } = prepareExpense({ ...emptyExpense, amount: "0" }, "2026-12-13");
  assert.match(expenseErrorsAfterEdit(errors, "amount", "2.").amount, /amount above zero/);
  assert.deepEqual(expenseErrorsAfterEdit({ ...errors, amount: "Server amount rejection." }, "amount", "2,50"), {
    categoryId: errors.categoryId,
  });
});
