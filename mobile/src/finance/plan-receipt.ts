import type { PlanMutation, PlanType } from "@/auth/planning-contract";
import type { PendingMutation } from "@/auth/session-storage";

export type PlanDetailTarget = { type: PlanType; id: string; month?: string };
export type SubmittedPlan = { key: string; payload: string; success: string };

function readReceiptCommand(marker: PendingMutation) {
  if (!marker.payload) return undefined;
  try {
    const command: Partial<PlanMutation> & { id?: string; month?: string } = JSON.parse(marker.payload);
    return command?.operation === marker.operation ? command : undefined;
  } catch {
    // A damaged or legacy payload can still be reconciled without routing.
    return undefined;
  }
}

function directPlanMessage(command: NonNullable<ReturnType<typeof readReceiptCommand>>) {
  if (command.operation === "plan.skip") return "Plan skipped for this month.";
  if (command.operation === "plan.undo") return "Monthly handling undone.";
  if (command.operation === "plan.delete") return "Plan deleted.";
  if (command.operation === "plan.lifecycle" && typeof command.active === "boolean") {
    return command.active ? "Plan activated." : "Plan deactivated.";
  }
}

export function recordedPlanMessage(marker: PendingMutation, submitted?: SubmittedPlan, detail?: PlanDetailTarget) {
  const command = readReceiptCommand(marker);
  if (!command) return undefined;
  if (submitted) {
    return submitted.key === marker.key && submitted.payload === marker.payload ? submitted.success : undefined;
  }
  // An ordinary detail has no draft. After restart the stored command is the
  // source of truth because a committed action can change or remove the record.
  if (!detail || command.id !== detail.id || command.type !== detail.type || command.month !== detail.month ||
    !("revision" in command) || typeof command.revision !== "string" || !command.revision) return undefined;
  return directPlanMessage(command);
}

export function planReceiptFeedback(marker: PendingMutation) {
  const command = readReceiptCommand(marker);
  return command && directPlanMessage(command);
}
