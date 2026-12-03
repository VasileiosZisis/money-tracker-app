import "server-only";

import { revalidatePath } from "next/cache";

export function revalidateTransactionPaths() {
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/insights");
  revalidatePath("/settings");
}
