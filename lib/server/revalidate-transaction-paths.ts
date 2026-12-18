import "server-only";

import { revalidatePath } from "next/cache";

export function revalidateTransactionPaths(includePlanned = false) {
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/insights");
  revalidatePath("/settings");
  if (includePlanned) revalidatePath("/planned");
}

export function revalidateInsightsAfterReceipt() {
  try {
    revalidatePath("/insights");
  } catch {
    // The recorded outcome remains authoritative if revalidation fails.
  }
}
