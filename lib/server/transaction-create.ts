import "server-only";

import type { TransactionInput } from "@/lib/validators/transaction";

export type TransactionClassificationError = {
  field: "type" | "categoryId" | "subcategoryId";
  message: string;
};

export async function validateTransactionClassification(
  input: Pick<TransactionInput, "type" | "categoryId" | "subcategoryId">,
  readCategoryType: () => Promise<TransactionInput["type"] | undefined>,
  hasSubcategory: () => Promise<boolean>,
): Promise<TransactionClassificationError | null> {
  const type = await readCategoryType();
  if (!type) return { field: "categoryId", message: "Category not found." };
  if (type !== input.type) return { field: "categoryId", message: "Category type does not match transaction type." };
  if (input.subcategoryId && !(await hasSubcategory())) {
    return { field: "subcategoryId", message: "Subcategory does not belong to the selected category." };
  }
  return null;
}

export function transactionCreateValues(input: TransactionInput) {
  return {
    type: input.type, amount: input.amount, localDate: input.localDate, categoryId: input.categoryId,
    subcategoryId: input.subcategoryId ?? null, source: input.source ?? null, note: input.note ?? null,
  };
}
