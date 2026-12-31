"use server";

import { revalidatePath } from "next/cache";

import {
  actionError,
  actionSuccess,
  type ActionResult,
} from "@/lib/actions/result";
import { getUserIdOrThrow } from "@/lib/auth/session";
import { updateWebAccountTimeZone, validateAccountTimeZone } from "@/lib/server/account-preferences";

export async function updateAccountTimeZone(
  timeZone: string,
): Promise<ActionResult> {
  const userId = await getUserIdOrThrow();
  const parsed = validateAccountTimeZone(timeZone);

  if (!parsed.success) {
    return actionError(parsed.error.issues[0]?.message ?? "Invalid time zone.");
  }

  try {
    const updated = await updateWebAccountTimeZone(userId, parsed.data);

    if (updated === 0) {
      return actionError("Account not found.");
    }
  } catch {
    return actionError("Could not update your time zone. Please try again.");
  }

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  revalidatePath("/transactions");
  revalidatePath("/planned");
  revalidatePath("/insights");
  return actionSuccess();
}
