export type PlanType = "BILL" | "INCOME";
export type PlanStatus = "upcoming" | "due-today" | "overdue" | "passed" | "paid" | "received" | "skipped" | "unavailable";
type Label = { id: string; name: string };
export type Plan = {
  id: string; type: PlanType; name: string; amount: string; day: number; isActive: boolean;
  category: Label & { isArchived: boolean }; subcategory: Label | null; source: string | null; note: string | null;
  revision: string;
};
export type Template = Plan & { lifecycleRevision: string; occurrenceCount: number };
export type MonthlyPlan = Plan & {
  month: string; status: PlanStatus; scheduledDate: string; defaultActualDate: string;
  monthRevision: string; canHandle: boolean; canUndo: boolean;
  occurrence: null | {
    id: string; origin: "LINKED" | "GENERATED" | null;
    transaction: null | { id: string; amount: string; localDate: string; category: string | null;
      subcategory: string | null; source: string | null; note: string | null };
  };
};
export type PlanCandidate = {
  id: string; amount: string; localDate: string; category: string; subcategory: string | null; source: string | null;
  sameAmount: boolean; sameCategory: boolean; sameSubcategory: boolean; revision: string;
};
export type PlanInput = {
  name: string; amount: string; day: number; categoryId: string; subcategoryId: string | null; source: string | null; note: string | null;
};
type Target = { type: PlanType; id: string; revision: string };
type MonthTarget = Target & { month: string };
export type PlanMutation =
  | { operation: "plan.create"; type: PlanType; input: PlanInput }
  | (Target & { operation: "plan.update"; input: PlanInput })
  | (Target & { operation: "plan.lifecycle"; active: boolean })
  | (Target & { operation: "plan.delete" })
  | (MonthTarget & { operation: "plan.generate"; amount: string; localDate: string; note: string | null })
  | (MonthTarget & { operation: "plan.link"; transactionId: string; candidateRevision: string })
  | (MonthTarget & { operation: "plan.skip" | "plan.undo" });

export const planOperations = [
  "plan.create", "plan.update", "plan.lifecycle", "plan.delete", "plan.generate", "plan.link", "plan.skip", "plan.undo",
] as const satisfies readonly PlanMutation["operation"][];
export type PlanPageQuery = { type?: PlanType; page?: string; snapshot?: string };
export type MonthlyPlanQuery = PlanPageQuery & { month: string; showHandled: "true" | "false" };
export type TemplateQuery = PlanPageQuery & { active?: "true" | "false"; id?: string };
export type PlanDetailQuery = { month: string; type: PlanType; id: string };
export type PlanCandidateQuery = PlanDetailQuery & { cursor?: string; revision: string };
