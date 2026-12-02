import "server-only";

import { db } from "@/lib/db";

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
