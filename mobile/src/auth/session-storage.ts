import { isRefreshToken, type FinanceMutationOperation } from "./account-api";

import { planOperations } from "./planning-contract";

export type PendingExpense = { key: string; month: string };
export type PendingMutation = { key: string; operation: FinanceMutationOperation; payload?: string; undoChangesActuals?: boolean };
export type StoredExpenseSession = { refreshToken: string; pendingExpense: PendingExpense };
export type StoredMutationSession = { refreshToken: string; pendingMutation: PendingMutation };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const mutationOperations: readonly FinanceMutationOperation[] = [
  "transaction.update", "transaction.delete", "category.create", "category.update", "category.lifecycle",
  "adjustment.create", "adjustment.update", "adjustment.delete", ...planOperations,
];

function readPlanningPayload(value: string, operation: string) {
  try {
    return JSON.parse(value)?.operation === operation ? value : undefined;
  } catch {
    return undefined;
  }
}

function readWriteSession(value: string | null): StoredExpenseSession | StoredMutationSession | null {
  if (!value?.startsWith("{")) return null;
  try {
    const { refreshToken, pendingExpense, pendingMutation } = JSON.parse(value);
    if (!isRefreshToken(refreshToken) || !!pendingExpense === !!pendingMutation) return null;
    if (pendingMutation) {
      if (typeof pendingMutation.key !== "string" || !uuid.test(pendingMutation.key) ||
        !mutationOperations.includes(pendingMutation.operation)) return null;
      const { key, operation, payload, undoChangesActuals } = pendingMutation;
      // Preserve the receipt key even if a stored payload cannot be replayed.
      const replay = operation.startsWith("plan.") && typeof payload === "string" && payload.length <= 8_192
        ? readPlanningPayload(payload, operation) : undefined;
      return { refreshToken, pendingMutation: { key, operation, ...(replay ? { payload: replay } : {}),
        ...(operation === "plan.undo" && typeof undoChangesActuals === "boolean" ? { undoChangesActuals } : {}) } };
    }
    if (!pendingExpense || typeof pendingExpense.key !== "string" ||
        !uuid.test(pendingExpense.key) || typeof pendingExpense.month !== "string" ||
        !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(pendingExpense.month)) return null;
    return { refreshToken, pendingExpense: { key: pendingExpense.key, month: pendingExpense.month } };
  } catch {
    return null;
  }
}

type SessionStorageOptions = {
  readSessionMarker(): Promise<string | null>;
  writeSessionMarker(active: boolean): Promise<void>;
  readCredential(): Promise<string | null>;
  writeCredential(value: string): Promise<void>;
  deleteCredential(): Promise<void>;
};

export function createSessionStorage(options: SessionStorageOptions) {
  async function clear() {
    // The marker is independent of the keychain and holds no credentials.
    // If either store can commit invalidation, a future launch cannot restore this session.
    const marked = await options.writeSessionMarker(false).then(() => true, () => false);
    try {
      await options.deleteCredential();
    } catch {
      try {
        await options.writeCredential("signed-out");
      } catch {
        if (!marked) throw new Error("Secure logout storage unavailable");
      }
    }
  }

  return {
    async read() {
      if (await options.readSessionMarker() !== "signed-in") return null;
      const credential = await options.readCredential();
      if (isRefreshToken(credential)) return credential;
      const session = readWriteSession(credential);
      if (session) return session;
      await clear();
      return null;
    },
    async write(refreshToken: string, pendingExpense: PendingExpense | null = null, pendingMutation: PendingMutation | null = null) {
      if (pendingExpense && pendingMutation) throw new Error("More than one unresolved write");
      const credential = pendingExpense ? JSON.stringify({
        refreshToken, pendingExpense: { key: pendingExpense.key, month: pendingExpense.month },
      }) : pendingMutation ? JSON.stringify({
        refreshToken, pendingMutation: {
          key: pendingMutation.key, operation: pendingMutation.operation, payload: pendingMutation.payload,
          undoChangesActuals: pendingMutation.operation === "plan.undo" ? pendingMutation.undoChangesActuals : undefined,
        },
      }) : refreshToken;
      await options.writeCredential(credential);
      await options.writeSessionMarker(true);
    },
    clear,
  };
}
