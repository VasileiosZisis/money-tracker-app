import { z } from "zod";
import { ownedRecordIdSchema, recordRevisionSchema } from "./mobile-finance";
import { plannedBillNameSchema, plannedBillDueDaySchema, plannedBillOccurrenceMonthSchema } from "./planned-bill";
import { isPostgresText } from "./postgres-text";
import { localDateSchema, mobileTransactionInputSchema } from "./transaction";

export const planTypeSchema = z.enum(["BILL", "INCOME"]);
export const planMonthSchema = plannedBillOccurrenceMonthSchema;
const { amount, source, note, categoryId, subcategoryId } = mobileTransactionInputSchema.shape;
export const planInputSchema = z.strictObject({
  name: z.string().refine(isPostgresText, "Name contains unsupported characters.").pipe(plannedBillNameSchema),
  amount, day: plannedBillDueDaySchema, source, note, categoryId, subcategoryId,
});
const keyed = { type: planTypeSchema, id: ownedRecordIdSchema, revision: recordRevisionSchema };
const monthly = { ...keyed, month: planMonthSchema };
export const plansMutationSchema = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("plan.create"), type: planTypeSchema, input: planInputSchema }),
  z.strictObject({ operation: z.literal("plan.update"), ...keyed, input: planInputSchema }),
  z.strictObject({ operation: z.literal("plan.lifecycle"), ...keyed, active: z.boolean() }),
  z.strictObject({ operation: z.literal("plan.delete"), ...keyed }),
  z.strictObject({ operation: z.literal("plan.generate"), ...monthly, amount, localDate: localDateSchema, note }),
  z.strictObject({ operation: z.literal("plan.link"), ...monthly, transactionId: ownedRecordIdSchema, candidateRevision: recordRevisionSchema }),
  z.strictObject({ operation: z.literal("plan.skip"), ...monthly }),
  z.strictObject({ operation: z.literal("plan.undo"), ...monthly }),
]).superRefine((command, context) => {
  if (command.operation === "plan.generate" && !command.localDate.startsWith(command.month + "-")) {
    context.addIssue({ code: "custom", path: ["localDate"], message: "Choose an actual date inside the selected month." });
  }
});
export type PlanType = z.infer<typeof planTypeSchema>;
export type PlanningMutation = z.infer<typeof plansMutationSchema>;
