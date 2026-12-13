import type { AdjustmentInput } from "@/auth/dashboard-contract";

export const adjustmentFieldOrder = ["amount", "effectiveMonth", "note"] as const;
export type AdjustmentField = typeof adjustmentFieldOrder[number];
export type AdjustmentErrors = Partial<Record<AdjustmentField, string>>;
const amountShape = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;
const monthShape = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;

export function normalizedAdjustmentAmount(value: string) {
  if (!amountShape.test(value)) return value;
  const [whole, fraction = ""] = value.split(".");
  return whole + "." + fraction.padEnd(2, "0");
}

function adjustmentFieldError(field: AdjustmentField, value: string, currentMonth: string) {
  switch (field) {
    case "amount":
      if (!amountShape.test(value.trim()) || normalizedAdjustmentAmount(value.trim()) === "0.00") {
        return "Enter a positive amount with up to 12 integer digits and 2 decimals.";
      }
      break;
    case "effectiveMonth":
      if (!monthShape.test(value) || value >= currentMonth) return "Enter a completed month in YYYY-MM format.";
      break;
    case "note":
      if (value.length > 500) return "Note must be 500 characters or fewer.";
      break;
  }
}

export function validateAdjustmentDraft(draft: AdjustmentInput, currentMonth: string): AdjustmentErrors {
  const errors: AdjustmentErrors = {};
  for (const field of adjustmentFieldOrder) {
    const message = adjustmentFieldError(field, draft[field], currentMonth);
    if (message) errors[field] = message;
  }
  return errors;
}

export function revalidateAdjustmentField(errors: AdjustmentErrors, field: AdjustmentField, value: string, currentMonth: string) {
  if (!errors[field]) return errors;
  const message = adjustmentFieldError(field, value, currentMonth);
  if (message === errors[field]) return errors;
  const next = { ...errors };
  if (message) next[field] = message;
  else delete next[field];
  return next;
}
