const assert = require("node:assert/strict");
const { test } = require("node:test");
const { matchingPickerChoices } = require("../src/components/picker-options.ts");

test("chart values search preserves all 13 options, order, and exact details after clearing", () => {
  const labels = ["December 2025", "January 2026", "February 2026", "March 2026", "April 2026", "May 2026",
    "June 2026", "July 2026", "August 2026", "September 2026", "October 2026", "November 2026", "December 2026 · Incomplete"];
  const months = labels.map((label, index) => ({ id: String(index), label,
    detail: label === "May 2026" ? "Income €1,300.00 · Spending €1,300.00 · Net result €0.00" : "Net result €8.00" }));
  assert.deepEqual(matchingPickerChoices(months, " Decem ", true), [months[0], months[12]]);
  assert.deepEqual(matchingPickerChoices(months, "MAY", true), [months[5]]);
  assert.deepEqual(matchingPickerChoices(months, "€1,300.00", true), [months[5]]);
  assert.deepEqual(matchingPickerChoices(months, "no such month", true), []);
  assert.deepEqual(matchingPickerChoices(months, "", true), months);
});

test("classification search keeps the original IDs, parent labels, and optional None ordering", () => {
  const options = [{ id: "utilities", label: "Utilities", detail: "Household" },
    { id: "archive", label: "Appliances", detail: "Household · Archived" }, { id: "", label: "None" }];
  assert.deepEqual(matchingPickerChoices(options, "").map(({ id }) => id), ["", "archive", "utilities"]);
  assert.deepEqual(matchingPickerChoices(options, "household").map(({ id }) => id), ["archive", "utilities"]);
  assert.deepEqual(matchingPickerChoices(options, " Archived "), [options[1]]);
  assert.deepEqual(options.map(({ id }) => id), ["utilities", "archive", ""]);
});
