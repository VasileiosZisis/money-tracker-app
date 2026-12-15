"use server";

import { listWebPlanningTemplates, webPlanInput, writeWebPlan } from "@/lib/server/web-planning";
import type {
  PlannedIncomeInput, UpdatePlannedIncomeInput, TogglePlannedIncomeActiveInput,
  MarkPlannedIncomeReceivedInput, LinkExistingTransactionToPlannedIncomeInput,
  SkipPlannedIncomeForMonthInput, UndoPlannedIncomeOccurrenceInput,
} from "@/lib/validators/planned-income";

const type = "INCOME";
type Revision = { revision: string };

export async function listPlannedIncomes() {
  return listWebPlanningTemplates(type);
}

export async function createPlannedIncome(values: PlannedIncomeInput) {
  return writeWebPlan({ operation: "plan.create", type, input: webPlanInput(values, values.expectedDayOfMonth) });
}

export async function updatePlannedIncome(values: UpdatePlannedIncomeInput & Revision) {
  return writeWebPlan({ operation: "plan.update", type, id: values.id,
    revision: values.revision, input: webPlanInput(values, values.expectedDayOfMonth) });
}

export async function togglePlannedIncomeActive(values: TogglePlannedIncomeActiveInput & Revision) {
  return writeWebPlan({ operation: "plan.lifecycle", type, id: values.id, revision: values.revision, active: values.isActive });
}

export async function deletePlannedIncome(id: string, revision: string) {
  return writeWebPlan({ operation: "plan.delete", type, id, revision });
}

export async function markPlannedIncomeReceived(values: MarkPlannedIncomeReceivedInput & Revision) {
  const { plannedIncomeId: id, amount, month, revision, localDate, note } = values;
  return writeWebPlan({ operation: "plan.generate", type, id, amount: String(amount), month, revision, localDate, note });
}

export async function linkExistingTransactionToPlannedIncome(values: LinkExistingTransactionToPlannedIncomeInput & Revision & { candidateRevision: string }) {
  const { plannedIncomeId: id, month, revision } = values;
  return writeWebPlan({ operation: "plan.link", type, id, month, revision, transactionId: values.transactionId, candidateRevision: values.candidateRevision });
}

export async function skipPlannedIncomeForMonth(values: SkipPlannedIncomeForMonthInput & Revision) {
  const { plannedIncomeId: id, month, revision } = values;
  return writeWebPlan({ operation: "plan.skip", type, id, month, revision });
}

export async function undoPlannedIncomeOccurrence(values: UndoPlannedIncomeOccurrenceInput & Revision) {
  const { plannedIncomeId: id, month, revision } = values;
  return writeWebPlan({ operation: "plan.undo", type, id, month, revision });
}
