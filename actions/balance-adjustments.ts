"use server";

import { revalidatePath } from "next/cache";
import { actionError, actionSuccess, type ActionResult } from "@/lib/actions/result";
import { deleteBalanceAdjustmentRecord, readBalanceAdjustments, saveBalanceAdjustmentRecord } from "@/lib/server/balance-adjustment-records";
import { requireWebFinanceAccount, webFinanceReader, WebFinanceSetupRequired, withWebFinanceStore } from "@/lib/server/web-finance-store";
import {
  balanceAdjustmentInputSchema, balanceAdjustmentEditSchema, deleteBalanceAdjustmentSchema,
  type CreateBalanceAdjustmentInput, type DeleteBalanceAdjustmentInput, type UpdateBalanceAdjustmentInput,
} from "@/lib/validators/balance-adjustment";

function validationError(message: string | undefined) {
  return actionError(message ?? "Invalid balance adjustment input.");
}

export async function listBalanceAdjustments() {
  const { userId } = await requireWebFinanceAccount();
  return (await readBalanceAdjustments(webFinanceReader, userId)).map((row) => ({
    ...row, createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt),
  }));
}

export async function createBalanceAdjustment(input: CreateBalanceAdjustmentInput): Promise<ActionResult> {
  return save(input);
}

export async function updateBalanceAdjustment(input: UpdateBalanceAdjustmentInput): Promise<ActionResult> {
  const parsed = balanceAdjustmentEditSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message);
  return save(input, parsed.data);
}

async function save(input: CreateBalanceAdjustmentInput, record?: { id: string; revision: string }): Promise<ActionResult> {
  const parsed = balanceAdjustmentInputSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message);
  try {
    const { userId } = await requireWebFinanceAccount();
    const result = await withWebFinanceStore(userId, (store) => saveBalanceAdjustmentRecord(store, userId, parsed.data, record));
    if (result.status === "missing") return actionError("Balance adjustment not found.");
    if (result.status === "stale") return actionError("This adjustment changed. Review the latest values before saving again.");
    if (result.status === "invalid_month") return actionError("Effective month must be a completed month.");
    if (result.status === "setup_required") throw new WebFinanceSetupRequired();
  } catch (error) {
    if (error instanceof WebFinanceSetupRequired) {
      return actionError(record ? "Configure your account time zone before editing money." : "Configure your account time zone before adding money.");
    }
    return actionError("Could not save balance adjustment. Please try again.");
  }
  revalidatePath("/dashboard");
  return actionSuccess();
}

export async function deleteBalanceAdjustment(input: DeleteBalanceAdjustmentInput): Promise<ActionResult> {
  const parsed = deleteBalanceAdjustmentSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message);
  try {
    const { userId } = await requireWebFinanceAccount();
    const result = await withWebFinanceStore(userId, (store) => deleteBalanceAdjustmentRecord(store, userId, parsed.data));
    if (result.status === "missing") return actionError("Balance adjustment not found.");
    if (result.status === "stale") return actionError("This adjustment changed. Review the latest values before deleting it.");
  } catch {
    return actionError("Could not delete balance adjustment. Please try again.");
  }
  revalidatePath("/dashboard");
  return actionSuccess();
}
