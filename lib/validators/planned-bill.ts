import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

import { categoryIdSchema } from "@/lib/validators/category";
import { optionalSubcategoryIdSchema } from "@/lib/validators/subcategory";
import {
  localDateSchema,
  transactionNoteSchema,
  transactionSourceSchema,
} from "@/lib/validators/transaction";

export const plannedBillIdSchema = z.string().cuid("Invalid planned bill id.");
export const plannedBillOccurrenceMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must be in YYYY-MM format.");
export const plannedBillTransactionIdSchema = z
  .string()
  .cuid("Invalid transaction id.");

export const plannedBillAmountSchema = z
  .union([z.string(), z.number()])
  .transform((raw) => (typeof raw === "number" ? raw.toString() : raw.trim()))
  .refine((value) => value.length > 0, "Amount is required.")
  .refine(
    (value) => /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value),
    "Amount must be a valid number with up to 2 decimals."
  )
  .transform((value) => new Prisma.Decimal(value))
  .refine((value) => value.gt(0), "Amount must be greater than 0.");

export const plannedBillDueDaySchema = z
  .number()
  .int("Due day must be a whole number.")
  .min(1, "Due day must be between 1 and 28.")
  .max(28, "Due day must be between 1 and 28.");

export const plannedBillNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required.")
  .max(120, "Name must be 120 characters or fewer.");

export const plannedBillInputSchema = z.object({
  name: plannedBillNameSchema,
  source: transactionSourceSchema,
  note: transactionNoteSchema,
  amount: plannedBillAmountSchema,
  dueDayOfMonth: z.coerce.number().pipe(plannedBillDueDaySchema),
  categoryId: categoryIdSchema,
  subcategoryId: optionalSubcategoryIdSchema,
  isActive: z.boolean({
    error: ({ input }) => input === undefined ? "Active status is required." : "Active status must be a boolean.",
  }),
});

export const updatePlannedBillSchema = plannedBillInputSchema.extend({
  id: plannedBillIdSchema,
});

export const togglePlannedBillActiveSchema = z.object({
  id: plannedBillIdSchema,
  isActive: z.boolean({
    error: ({ input }) => input === undefined ? "Active status is required." : "Active status must be a boolean.",
  }),
});

export const markPlannedBillPaidSchema = z
  .object({
    plannedBillId: plannedBillIdSchema,
    month: plannedBillOccurrenceMonthSchema,
    amount: plannedBillAmountSchema,
    localDate: localDateSchema,
    note: transactionNoteSchema,
  })
  .refine((value) => value.localDate.startsWith(`${value.month}-`), {
    message: "Payment date must be inside the selected month.",
    path: ["localDate"],
  });

export const skipPlannedBillForMonthSchema = z.object({
  plannedBillId: plannedBillIdSchema,
  month: plannedBillOccurrenceMonthSchema,
});

export const undoPlannedBillOccurrenceSchema = z.object({
  plannedBillId: plannedBillIdSchema,
  month: plannedBillOccurrenceMonthSchema,
});

export const linkExistingTransactionToPlannedBillSchema = z.object({
  plannedBillId: plannedBillIdSchema,
  transactionId: plannedBillTransactionIdSchema,
  month: plannedBillOccurrenceMonthSchema,
});

export type PlannedBillInput = {
  name: string;
  source?: string;
  note?: string;
  amount: string | number;
  dueDayOfMonth: string | number;
  categoryId: string;
  subcategoryId?: string;
  isActive: boolean;
};

export type UpdatePlannedBillInput = PlannedBillInput & {
  id: string;
};

export type TogglePlannedBillActiveInput = {
  id: string;
  isActive: boolean;
};

export type MarkPlannedBillPaidInput = {
  plannedBillId: string;
  month: string;
  amount: string | number;
  localDate: string;
  note?: string;
};

export type SkipPlannedBillForMonthInput = {
  plannedBillId: string;
  month: string;
};

export type UndoPlannedBillOccurrenceInput = {
  plannedBillId: string;
  month: string;
};

export type LinkExistingTransactionToPlannedBillInput = {
  plannedBillId: string;
  transactionId: string;
  month: string;
};
