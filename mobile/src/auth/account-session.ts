import { QueryClient } from "@tanstack/react-query";

import { AccountApiError, type AccountApi, type AccountPreferences, type Tokens, type TransactionFilters, type TransactionType } from "./account-api";
import type { requestGoogleIdToken } from "./google-sign-in";

type Store = {
  read(): Promise<string | null>;
  write(refreshToken: string): Promise<void>;
  clear(): Promise<void>;
};

type Notice = "connectivity" | "signin-failed" | "web-account-required" | "session-ended" |
  "storage-unavailable" | "revocation-unconfirmed" | "refresh-uncertain" | { retryAfterSeconds: number };

type Snapshot = {
  phase: "starting" | "signed-out" | "signing-in" | "session";
  account: AccountPreferences | null;
  accessExpiresAt: number | null;
  busy: boolean;
  notice: Notice | null;
};

type Lifecycle = {
  abort: AbortController;
  cache: QueryClient;
  refreshToken: string | null;
  tokens: Tokens | null;
  renewing: Promise<void> | null;
  reading: Promise<void> | null;
  recovering: Promise<void> | null;
  privacyRevision: number;
  lastComplete: AccountPreferences | null;
  retryAt: number;
  uncertain: boolean;
};

const profileKey = ["me"] as const;
const initial: Snapshot = { phase: "starting", account: null, accessExpiresAt: null, busy: true, notice: null };
const gone = new Error("Session ended");

export function createAccountSession(
  api: AccountApi,
  store: Store,
  signInWithGoogle: (nonce: string) => ReturnType<typeof requestGoogleIdToken>,
  now = Date.now,
) {
  let snapshot = initial;
  let current: Lifecycle | null = null;
  let starting: Promise<void> | null = null;
  let storage = Promise.resolve();
  let clearing = false;
  let cleanupRequired = false;
  const listeners = new Set<() => void>();

  function publish(state: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...state };
    for (const listener of listeners) listener();
  }

  function startLifecycle(refreshToken: string | null) {
    const lifecycle: Lifecycle = {
      abort: new AbortController(),
      cache: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
      refreshToken, tokens: null, renewing: null, reading: null, recovering: null,
      privacyRevision: 0, lastComplete: null, retryAt: 0, uncertain: false,
    };
    current = lifecycle;
    return lifecycle;
  }

  function assertCurrent(lifecycle: Lifecycle) {
    if (current !== lifecycle) throw gone;
  }

  // An in-flight write always settles before a queued deletion or a later account's write.
  function queueStorage<T>(work: () => Promise<T>): Promise<T> {
    const result = storage.then(work);
    storage = result.then(() => {}, () => {});
    return result;
  }

  async function end(notice: Notice | null, revoke: boolean) {
    if (clearing) return;
    clearing = true;
    const lifecycle = current;
    const refresh = lifecycle?.refreshToken;
    current = null;
    lifecycle?.abort.abort();
    lifecycle?.cache.clear();
    publish({ phase: "signed-out", account: null, accessExpiresAt: null, busy: true, notice: null });
    const [local, remote] = await Promise.allSettled([
      queueStorage(() => store.clear()),
      revoke && refresh ? api.logout(refresh) : Promise.resolve(),
    ]);
    clearing = false;
    cleanupRequired = local.status === "rejected";
    publish({ busy: false, notice: cleanupRequired ? "storage-unavailable" :
      remote.status === "rejected" ? "revocation-unconfirmed" : notice });
  }

  async function adopt(lifecycle: Lifecycle, tokens: Tokens) {
    assertCurrent(lifecycle);
    // Keep the new credential available to logout during the secure write.
    lifecycle.refreshToken = tokens.refreshToken;
    try {
      await queueStorage(async () => {
        assertCurrent(lifecycle);
        await store.write(tokens.refreshToken);
      });
    } catch (error) {
      if (current === lifecycle) await end("storage-unavailable", true);
      throw error;
    }
    assertCurrent(lifecycle);
    lifecycle.tokens = tokens;
    lifecycle.uncertain = false;
  }

  function retryAfter(lifecycle: Lifecycle, error: unknown) {
    if (!(error instanceof AccountApiError) || !error.retryAfterSeconds) return null;
    lifecycle.retryAt = now() + error.retryAfterSeconds * 1000;
    return { retryAfterSeconds: error.retryAfterSeconds };
  }

  function renew(lifecycle: Lifecycle) {
    if (lifecycle.renewing) return lifecycle.renewing;
    const credential = lifecycle.refreshToken;
    if (!credential) return Promise.reject(gone);
    lifecycle.renewing = (async () => {
      try {
        const tokens = await api.refresh(credential, lifecycle.abort.signal);
        await adopt(lifecycle, tokens);
      } catch (error) {
        if (current === lifecycle && error instanceof AccountApiError &&
            error.status === 401 && error.code === "UNAUTHENTICATED") {
          await end("session-ended", false);
        } else if (current === lifecycle && !(error instanceof AccountApiError && error.status === 429)) {
          // A lost response or failed commit can have consumed the old token.
          lifecycle.uncertain = true;
        }
        throw error;
      } finally {
        lifecycle.renewing = null;
      }
    })();
    return lifecycle.renewing;
  }

  function hideAccount(lifecycle: Lifecycle) {
    lifecycle.privacyRevision++;
    if (!lifecycle.reading) lifecycle.cache.removeQueries({ queryKey: profileKey });
    publish({ account: null, accessExpiresAt: null });
  }

  function revalidate(manual = false) {
    const lifecycle = current;
    if (!lifecycle || snapshot.phase !== "session") return Promise.resolve();
    const expired = !lifecycle.tokens || Date.parse(lifecycle.tokens.accessTokenExpiresAt) <= now();
    if (expired && snapshot.account) hideAccount(lifecycle);
    if (lifecycle.reading) return lifecycle.reading;
    if (lifecycle.retryAt > now()) return Promise.resolve();
    if (lifecycle.uncertain && !manual) return Promise.resolve();

    publish({ busy: true, notice: null });
    lifecycle.reading = (async () => {
      try {
        // Renew on cold start or known local expiry, with at most one renewal for this read.
        if (expired) await renew(lifecycle);
        assertCurrent(lifecycle);
        const sent = { tokens: null as Tokens | null, revision: lifecycle.privacyRevision };
        const account = await lifecycle.cache.fetchQuery({
          queryKey: profileKey,
          queryFn: async () => {
            const read = () => {
              sent.tokens = lifecycle.tokens;
              sent.revision = lifecycle.privacyRevision;
              if (!sent.tokens) throw gone;
              return api.me(sent.tokens.accessToken, lifecycle.abort.signal);
            };
            try {
              return await read();
            } catch (error) {
              if (!(error instanceof AccountApiError) || error.status !== 401) throw error;
              assertCurrent(lifecycle);
              if (sent.tokens === lifecycle.tokens) {
                hideAccount(lifecycle);
                if (expired) throw error;
                await renew(lifecycle);
              } else if (!lifecycle.tokens) {
                throw gone;
              }
              assertCurrent(lifecycle);
              return read();
            }
          },
        });
        assertCurrent(lifecycle);
        if (!lifecycle.tokens || sent.tokens !== lifecycle.tokens || sent.revision !== lifecycle.privacyRevision) {
          publish({ busy: false });
          return;
        }
        const accessExpiresAt = Date.parse(lifecycle.tokens.accessTokenExpiresAt);
        if (accessExpiresAt <= now()) {
          hideAccount(lifecycle);
          publish({ busy: false, notice: "connectivity" });
        } else {
          if (account.setupStatus === "COMPLETE") {
            lifecycle.lastComplete = account;
          } else if (lifecycle.lastComplete) {
            lifecycle.privacyRevision++;
            lifecycle.lastComplete = null;
            lifecycle.cache.removeQueries({ queryKey: ["finance"] });
          }
          publish({ account, accessExpiresAt, busy: false });
        }
      } catch (error) {
        if (current !== lifecycle) return;
        if (error instanceof AccountApiError && error.status === 401 && !lifecycle.uncertain) {
          await end("session-ended", true);
          return;
        }
        if (!lifecycle.tokens || Date.parse(lifecycle.tokens.accessTokenExpiresAt) <= now()) hideAccount(lifecycle);
        publish({ busy: false, notice: retryAfter(lifecycle, error) ??
          (lifecycle.uncertain ? "refresh-uncertain" : "connectivity") });
      } finally {
        lifecycle.reading = null;
      }
    })();
    return lifecycle.reading;
  }

  function recoverFinancialAccess(lifecycle: Lifecycle, sent: Tokens | null, needsSetup: boolean) {
    assertCurrent(lifecycle);
    if (lifecycle.recovering) return lifecycle.recovering;
    if (!needsSetup && sent !== lifecycle.tokens && lifecycle.tokens) {
      return lifecycle.reading ?? Promise.resolve();
    }
    const pending = lifecycle.reading;
    if (!needsSetup) lifecycle.tokens = null;
    hideAccount(lifecycle);
    lifecycle.recovering = (async () => {
      try {
        await pending;
        assertCurrent(lifecycle);
        await revalidate();
      } finally {
        lifecycle.recovering = null;
      }
    })();
    return lifecycle.recovering;
  }

  async function financialRead<T>(lifecycle: Lifecycle, work: (token: string) => Promise<T>, signal?: AbortSignal): Promise<T> {
    function activeTokens() {
      assertCurrent(lifecycle);
      if (signal?.aborted || snapshot.account?.setupStatus !== "COMPLETE" ||
          !lifecycle.tokens || Date.parse(lifecycle.tokens.accessTokenExpiresAt) <= now()) throw gone;
      return lifecycle.tokens;
    }

    async function read(sent: Tokens) {
      const revision = lifecycle.privacyRevision;
      const value = await work(sent.accessToken);
      if (sent !== activeTokens() || revision !== lifecycle.privacyRevision) throw gone;
      return value;
    }

    assertCurrent(lifecycle);
    const initialTokens = lifecycle.tokens;
    if (!initialTokens || Date.parse(initialTokens.accessTokenExpiresAt) <= now()) {
      await recoverFinancialAccess(lifecycle, initialTokens, false);
    }
    const sent = activeTokens();
    try {
      return await read(sent);
    } catch (error) {
      assertCurrent(lifecycle);
      if (error instanceof AccountApiError && error.code === "SETUP_REQUIRED") {
        await recoverFinancialAccess(lifecycle, sent, true);
      }
      if (!(error instanceof AccountApiError) || error.status !== 401) throw error;
      await recoverFinancialAccess(lifecycle, sent, false);
      const next = activeTokens();
      try {
        return await read(next);
      } catch (retryError) {
        if (retryError instanceof AccountApiError && retryError.code === "SETUP_REQUIRED") {
          await recoverFinancialAccess(lifecycle, next, true);
        }
        if (current === lifecycle && lifecycle.tokens === next && retryError instanceof AccountApiError && retryError.status === 401) {
          await end("session-ended", true);
        }
        throw retryError;
      }
    }
  }

  function getFinancialScope() {
    const lifecycle = current;
    if (!lifecycle?.lastComplete) return null;
    return {
      cache: lifecycle.cache,
      account: lifecycle.lastComplete,
      ready: snapshot.account?.setupStatus === "COMPLETE",
      dashboard: (signal?: AbortSignal) =>
        financialRead(lifecycle, (token) => api.dashboard(token, lifecycle.abort.signal, signal), signal),
      categories: (type?: TransactionType, signal?: AbortSignal) =>
        financialRead(lifecycle, (token) => api.categories(type, token, lifecycle.abort.signal, signal), signal),
      transactions: (filters: TransactionFilters, signal?: AbortSignal) =>
        financialRead(lifecycle, (token) => api.transactions(filters, token, lifecycle.abort.signal, signal), signal),
    };
  }

  function start() {
    if (starting || snapshot.phase !== "starting") return starting ?? Promise.resolve();
    publish({ busy: true, notice: null });
    starting = (async () => {
      try {
        const credential = await queueStorage(() => store.read());
        if (!credential) {
          publish({ phase: "signed-out", busy: false });
          return;
        }
        startLifecycle(credential);
        publish({ phase: "session" });
        await revalidate();
      } catch {
        publish({ busy: false, notice: "storage-unavailable" });
      } finally {
        starting = null;
      }
    })();
    return starting;
  }

  let signInRetryAt = 0;
  async function signIn() {
    if (snapshot.phase !== "signed-out" || clearing || signInRetryAt > now()) return;
    if (cleanupRequired) {
      await end(null, false);
      if (cleanupRequired || snapshot.phase !== "signed-out" || clearing || current) return;
    }
    const lifecycle = startLifecycle(null);
    publish({ phase: "signing-in", busy: true, notice: null });
    try {
      const { challengeId, nonce, expiresAt } = await api.challenge(lifecycle.abort.signal);
      assertCurrent(lifecycle);
      const result = await signInWithGoogle(nonce);
      assertCurrent(lifecycle);
      if (result.status === "cancelled") {
        current = null;
        publish({ phase: "signed-out", busy: false });
        return;
      }
      if (result.status !== "token" || Date.parse(expiresAt) <= now()) {
        throw new AccountApiError("GOOGLE_AUTH_FAILED");
      }
      const tokens = await api.exchange(challengeId, result.idToken, lifecycle.abort.signal);
      if (current !== lifecycle) {
        await api.logout(tokens.refreshToken).catch(() => {});
        return;
      }
      await adopt(lifecycle, tokens);
      publish({ phase: "session" });
      await revalidate();
    } catch (error) {
      if (current !== lifecycle) return;
      current = null;
      const retry = retryAfter(lifecycle, error);
      signInRetryAt = lifecycle.retryAt;
      const notice = error instanceof AccountApiError && error.code === "WEB_ACCOUNT_REQUIRED"
        ? "web-account-required"
        : error instanceof AccountApiError && (error.code === "NETWORK" || error.code === "TEMPORARILY_UNAVAILABLE")
          ? "connectivity" : "signin-failed";
      publish({ phase: "signed-out", busy: false, notice: retry ?? notice });
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    start,
    signIn,
    revalidate,
    getFinancialScope,
    signOut: () => end(null, true),
  };
}

export type AccountSession = ReturnType<typeof createAccountSession>;
export type FinancialScope = NonNullable<ReturnType<AccountSession["getFinancialScope"]>>;
