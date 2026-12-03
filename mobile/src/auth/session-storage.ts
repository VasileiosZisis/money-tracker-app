import { isRefreshToken } from "./account-api";

export type PendingExpense = { key: string; month: string };
export type StoredExpenseSession = { refreshToken: string; pendingExpense: PendingExpense };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function readExpenseSession(value: string | null): StoredExpenseSession | null {
  if (!value?.startsWith("{")) return null;
  try {
    const { refreshToken, pendingExpense } = JSON.parse(value);
    if (!isRefreshToken(refreshToken) || !pendingExpense || typeof pendingExpense.key !== "string" ||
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
      const session = readExpenseSession(credential);
      if (session) return session;
      await clear();
      return null;
    },
    async write(refreshToken: string, pendingExpense: PendingExpense | null = null) {
      await options.writeCredential(pendingExpense ? JSON.stringify({
        refreshToken, pendingExpense: { key: pendingExpense.key, month: pendingExpense.month },
      }) : refreshToken);
      await options.writeSessionMarker(true);
    },
    clear,
  };
}
