import "server-only";

import { revalidatePath } from "next/cache";
import type { PlanningMutation } from "@/lib/validators/planning";
import { revalidateTransactionPaths } from "./revalidate-transaction-paths";

export function revalidatePlanningPaths(operation: PlanningMutation["operation"]) {
  if (operation === "plan.generate" || operation === "plan.undo") {
    revalidateTransactionPaths(true);
    return;
  }
  revalidatePath("/planned");
  revalidatePath("/dashboard");
  if (operation === "plan.update" || operation === "plan.link" || operation === "plan.delete") {
    revalidatePath("/transactions");
  }
}
