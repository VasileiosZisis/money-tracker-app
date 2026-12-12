import "server-only";

import { revalidatePath } from "next/cache";

export function revalidateTransactionPaths(includePlanned = false) {
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/insights");
  revalidatePath("/settings");
  if (includePlanned) revalidatePath("/planned");
}
