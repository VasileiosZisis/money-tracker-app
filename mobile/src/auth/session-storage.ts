import { isRefreshToken } from "./account-api";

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
      await clear();
      return null;
    },
    async write(refreshToken: string) {
      await options.writeCredential(refreshToken);
      await options.writeSessionMarker(true);
    },
    clear,
  };
}
