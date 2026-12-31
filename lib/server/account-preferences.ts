import "server-only";

import { db } from "@/lib/db";
import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import { timeZoneSchema } from "@/lib/validators/setup";
import { optionalMobileRow, readMobileDatabaseTime } from "@/lib/auth/mobile/lifecycle-store";
import { readMobileFinanceWithAccount, type FinancialWriteIdentity } from "@/lib/server/mobile-transaction-create";
import { updateAccountTimeZoneStatement } from "./account-time-zone-statement";

export class AccountNotFoundError extends Error {
  constructor() {
    super("Unauthorized");
  }
}

/** The caller supplies the internal user ID resolved by server-side authentication. */
export async function loadAccountPreferences(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      currency: true,
      hasCompletedSetup: true,
      timeZone: true,
    },
  });

  if (!user) {
    throw new AccountNotFoundError();
  }

  return {
    userId,
    ...user,
  };
}

export function validateAccountTimeZone(value: unknown) {
  return timeZoneSchema.safeParse(value);
}

export async function updateWebAccountTimeZone(userId: string, timeZone: string) {
  return db.$executeRawUnsafe(updateAccountTimeZoneStatement, userId, timeZone, null);
}

export function readMobileTimeZoneSettings(identity: FinancialWriteIdentity, accessDigest: Uint8Array) {
  return readMobileFinanceWithAccount(identity, accessDigest, async (tx, account) => {
    const revision = optionalMobileRow((await tx.query<{ revision: string }>("readTimeZoneRevision", [account.userId])).rows);
    if (!revision) throw new AccountNotFoundError();
    return { status: "ready" as const, timeZone: account.timeZone, revision: revision.revision };
  });
}

export function updateMobileAccountTimeZone(
  identity: FinancialWriteIdentity, accessDigest: Uint8Array, timeZone: string, revision: string,
) {
  return readMobileFinanceWithAccount(identity, accessDigest, async (tx, account) => {
    const result = await tx.query("updateTimeZone", [account.userId, timeZone, revision]);
    if (result.rowCount !== 1) return { status: "stale" as const };
    const localDate = getLocalDateInTimeZone(timeZone, await readMobileDatabaseTime(tx));
    return { status: "saved" as const, timeZone, localDate, currentMonth: localDate.slice(0, 7) };
  }, "write");
}
