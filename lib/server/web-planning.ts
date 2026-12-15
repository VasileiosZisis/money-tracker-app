import "server-only";

import { actionError, actionSuccess } from "@/lib/actions/result";
import { revalidatePlanningPaths } from "./revalidate-planning-paths";
import { plansMutationSchema, type PlanType } from "@/lib/validators/planning";
import { applyPlanningMutation, readPlanningTemplates } from "./planning-records";
import { requireWebFinanceAccount, webFinanceReader, withWebFinanceStore } from "./web-finance-store";

export async function listWebPlanningTemplates(type: PlanType) {
  const { userId } = await requireWebFinanceAccount();
  return (await readPlanningTemplates(webFinanceReader, userId, { type })).items.map((item) => ({
    ...item, categoryId: item.category.id, subcategoryId: item.subcategory?.id ?? null,
    dueDayOfMonth: item.day, expectedDayOfMonth: item.day,
  }));
}

export async function writeWebPlan(input: unknown) {
  const { userId } = await requireWebFinanceAccount();
  const parsed = plansMutationSchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Invalid planned item.");
  try {
    const result = await withWebFinanceStore(userId, (store) => applyPlanningMutation(store, userId, parsed.data));
    if (result.status === "missing") return actionError("Planned item not found.");
    if (result.status === "stale") return actionError("This planned item or its transaction changed. Review it and try again.");
    if (result.status === "invalid_classification") return actionError(result.error.message);
  } catch {
    return actionError("The planned item couldn’t be updated. Please try again.");
  }
  revalidatePlanningPaths(parsed.data.operation);
  return actionSuccess();
}

export function webPlanInput(values: {
  name: string; amount: string | number; categoryId: string; subcategoryId?: string;
  source?: string; note?: string;
}, day: string | number) {
  return { name: values.name, amount: String(values.amount), day: Number(day), categoryId: values.categoryId,
    subcategoryId: values.subcategoryId, source: values.source, note: values.note };
}
