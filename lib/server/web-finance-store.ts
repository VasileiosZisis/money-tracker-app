import "server-only";

import type { MobileParameter } from "@/lib/auth/mobile/mobile-transaction";
import { getAuthenticatedUserPreferences } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { financeMutationStatements } from "./finance-mutation-statements";
import type { FinanceStatement, FinanceStore } from "./finance-mutation-store";
import { resolveAccountSetup } from "./account-setup";

export class WebFinanceSetupRequired extends Error {}

export async function requireWebFinanceAccount() {
  const preferences = await getAuthenticatedUserPreferences();
  const setup = resolveAccountSetup(preferences);
  if (setup.setupStatus !== "COMPLETE") {
    throw new WebFinanceSetupRequired("Complete account setup before opening financial data.");
  }
  return { userId: preferences.userId, currency: preferences.currency, timeZone: setup.timeZone };
}

export async function lockWebFinanceWrites(tx: Pick<typeof db, "$queryRawUnsafe">, userId: string) {
  await tx.$queryRawUnsafe(financeMutationStatements.lockFinanceWrites[1], userId);
}

export function withWebFinanceStore<T>(userId: string, operation: (store: FinanceStore) => Promise<T>) {
  return db.$transaction(async (tx) => {
    await lockWebFinanceWrites(tx, userId);
    const [preferences] = await tx.$queryRaw<Parameters<typeof resolveAccountSetup>[0][]>`
      SELECT "hasCompletedSetup", "timeZone" FROM "User" WHERE "id" = ${userId} FOR SHARE
    `;
    if (!preferences || resolveAccountSetup(preferences).setupStatus !== "COMPLETE") {
      throw new WebFinanceSetupRequired("Complete account setup before opening financial data.");
    }
    return operation({
      async query<Row extends object>(name: FinanceStatement, values: readonly MobileParameter[] = []) {
        const rows = await tx.$queryRawUnsafe<Row[]>(financeMutationStatements[name][1], ...values);
        return { rows, rowCount: rows.length };
      },
    });
  });
}
