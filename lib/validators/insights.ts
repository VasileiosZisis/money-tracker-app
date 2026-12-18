import { z } from "zod";
import { ownedRecordIdSchema } from "./mobile-finance";

export const mobileInsightsQuery = z.strictObject({
  period: z.enum(["3", "6", "12"]).optional().transform((value) => value === "3" ? 3 : value === "12" ? 12 : 6),
  categoryId: ownedRecordIdSchema.optional(),
  changeWindow: z.enum(["1", "3", "6"]).optional(),
  changeMonth: z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/).optional(),
});
