"use server";

import { listWebPlanningTemplates, webPlanInput, writeWebPlan } from "@/lib/server/web-planning";
import type {
  PlannedBillInput, UpdatePlannedBillInput, TogglePlannedBillActiveInput,
  MarkPlannedBillPaidInput, LinkExistingTransactionToPlannedBillInput,
  SkipPlannedBillForMonthInput, UndoPlannedBillOccurrenceInput,
} from "@/lib/validators/planned-bill";

const type = "BILL";
type Revision = { revision: string };

export async function listPlannedBills() {
  return listWebPlanningTemplates(type);
}

export async function createPlannedBill(values: PlannedBillInput) {
  return writeWebPlan({ operation: "plan.create", type, input: webPlanInput(values, values.dueDayOfMonth) });
}

export async function updatePlannedBill(values: UpdatePlannedBillInput & Revision) {
  return writeWebPlan({ operation: "plan.update", type, id: values.id,
    revision: values.revision, input: webPlanInput(values, values.dueDayOfMonth) });
}

export async function togglePlannedBillActive(values: TogglePlannedBillActiveInput & Revision) {
  return writeWebPlan({ operation: "plan.lifecycle", type, id: values.id, revision: values.revision, active: values.isActive });
}

export async function deletePlannedBill(id: string, revision: string) {
  return writeWebPlan({ operation: "plan.delete", type, id, revision });
}

export async function markPlannedBillPaid(values: MarkPlannedBillPaidInput & Revision) {
  const { plannedBillId: id, amount, month, revision, localDate, note } = values;
  return writeWebPlan({ operation: "plan.generate", type, id, amount: String(amount), month, revision, localDate, note });
}

export async function linkExistingTransactionToPlannedBill(values: LinkExistingTransactionToPlannedBillInput & Revision & { candidateRevision: string }) {
  const { plannedBillId: id, month, revision } = values;
  return writeWebPlan({ operation: "plan.link", type, id, month, revision, transactionId: values.transactionId, candidateRevision: values.candidateRevision });
}

export async function skipPlannedBillForMonth(values: SkipPlannedBillForMonthInput & Revision) {
  const { plannedBillId: id, month, revision } = values;
  return writeWebPlan({ operation: "plan.skip", type, id, month, revision });
}

export async function undoPlannedBillOccurrence(values: UndoPlannedBillOccurrenceInput & Revision) {
  const { plannedBillId: id, month, revision } = values;
  return writeWebPlan({ operation: "plan.undo", type, id, month, revision });
}
