import { z } from "zod";
import { categoryIdSchema, categoryNameSchema, createCategorySchema } from "./category";
import { mobileTransactionInputSchema } from "./transaction";
import { subcategoryIdSchema, subcategoryNameSchema } from "./subcategory";
import { isPostgresText } from "./postgres-text";

export const recordRevisionSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const ownedRecordIdSchema = z.string().min(1).max(256).refine((value) => value === value.trim() && !/[\x00-\x1f\x7f]/.test(value));
export const editTransactionRequest = z.strictObject({ revision: recordRevisionSchema, transaction: mobileTransactionInputSchema });
export const deleteTransactionRequest = z.strictObject({ revision: recordRevisionSchema });
const classificationText = z.string().refine(isPostgresText, "The name contains unsupported characters.");
export const createCategoryRequest = createCategorySchema.extend({
  name: classificationText.pipe(categoryNameSchema),
}).strict().superRefine(({ subcategoryNames }, context) => {
  if (subcategoryNames?.some((name) => !isPostgresText(name))) {
    context.addIssue({ code: "custom", path: ["subcategoryNames"], message: "A subcategory name contains unsupported characters." });
  }
});
export const changeCategoryLifecycleRequest = z.strictObject({ revision: recordRevisionSchema, archived: z.boolean() });
export const categoryPatchRequest = z.strictObject({
  revision: recordRevisionSchema,
  name: classificationText.refine((name) => categoryNameSchema.safeParse(name).success, "Category name must be between 1 and 50 characters.").optional(),
  renamed: z.array(z.strictObject({
    id: subcategoryIdSchema,
    name: classificationText.refine((name) => subcategoryNameSchema.safeParse(name).success, "Subcategory name must be between 1 and 50 characters."),
  })).max(1_000),
  added: z.array(classificationText.pipe(subcategoryNameSchema)).max(1_000),
  removed: z.array(subcategoryIdSchema).max(1_000),
}).superRefine(({ renamed, removed }, context) => {
  const ids = [...renamed.map(({ id }) => id), ...removed];
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: "custom", message: "Each subcategory can only be submitted once.", path: ["renamed"] });
  }
});
export const categoryRecordIdSchema = categoryIdSchema;
const financeMutationOperations = [
  "transaction.update", "transaction.delete",
  "category.create", "category.update", "category.lifecycle",
  "adjustment.create", "adjustment.update", "adjustment.delete",
  "plan.create", "plan.update", "plan.lifecycle", "plan.delete", "plan.generate", "plan.link", "plan.skip", "plan.undo",
] as const;
export type FinanceWriteOperation = "transaction.create" | typeof financeMutationOperations[number];
export const reconcileFinanceRequest = z.strictObject({ operation: z.enum(financeMutationOperations) });
