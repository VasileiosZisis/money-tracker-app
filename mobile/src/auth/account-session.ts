import { QueryClient } from "@tanstack/react-query";

import { AccountApiError, type AccountApi, type AccountPreferences, type ExpenseInput, type FinanceMutation, type InsightsQuery, type Tokens, type TransactionFilters, type TransactionType } from "./account-api";
import type { requestGoogleIdToken } from "./google-sign-in";
import type { PendingExpense, PendingImport, PendingMutation, StoredExpenseSession, StoredImportSession, StoredMutationSession } from "./session-storage";
import type { CsvConfirmInput, CsvOutcome, CsvPreviewInput, CsvReviewInput } from "./csv-contract";
import type { BalanceRange } from "./dashboard-contract";
import type { MonthlyPlanQuery, PlanCandidateQuery, PlanDetailQuery, TemplateQuery } from "./planning-contract";

type Store = {
  read(): Promise<string | StoredExpenseSession | StoredMutationSession | StoredImportSession | null>;
  write(refreshToken: string, pendingExpense?: PendingExpense | null, pendingMutation?: PendingMutation | null,
    pendingImport?: PendingImport | null): Promise<void>;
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
  pendingWrite: PendingWrite | null;
  pendingImport: PendingImport | null;
  importOutcome: CsvOutcome | null;
  writeAttempt: { serialized: string; dispatch: DispatchWrite } | null;
  savingWrite: boolean;
};

type PendingWrite = PendingExpense | PendingMutation;
type DispatchWrite = (key: string, token: string, signal: AbortSignal) => Promise<{ id: string }>;
type WriteResult =
  | { status: "saved"; id: string }
  | { status: "rejected"; error: AccountApiError }
  | { status: "busy" | "uncertain" | "reconcile" | "storage" | "unavailable" };

const profileKey = ["me"] as const;
const initial: Snapshot = { phase: "starting", account: null, accessExpiresAt: null, busy: true, notice: null };
const gone = new Error("Session ended");

export const insightsQueryKey = ["finance", "insights"] as const;

function cancelInsights(cache: QueryClient) {
  // An initial fetch with no cached data can otherwise be reused by an
  // invalidation, even if it already read a snapshot from before the write.
  void cache.cancelQueries({ queryKey: insightsQueryKey });
}

function mutationMarker(value: PendingWrite | null): value is PendingMutation {
  return value !== null && "operation" in value;
}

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

  function startLifecycle(refreshToken: string | null, pendingWrite: PendingWrite | null = null, pendingImport: PendingImport | null = null) {
    const lifecycle: Lifecycle = {
      abort: new AbortController(),
      cache: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
      refreshToken, tokens: null, renewing: null, reading: null, recovering: null,
      privacyRevision: 0, lastComplete: null, retryAt: 0, uncertain: false,
      pendingWrite, pendingImport, importOutcome: null, writeAttempt: null, savingWrite: false,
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

  function storeCredential(refreshToken: string, pending: PendingWrite | null, pendingImport?: PendingImport | null) {
    if (pendingImport) return mutationMarker(pending) ? store.write(refreshToken, null, pending, pendingImport)
      : store.write(refreshToken, pending, null, pendingImport);
    return mutationMarker(pending) ? store.write(refreshToken, null, pending) : store.write(refreshToken, pending);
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
        await storeCredential(tokens.refreshToken, lifecycle.pendingWrite, lifecycle.pendingImport);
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

  function clearDraftOnSetupLoss(lifecycle: Lifecycle) {
    lifecycle.writeAttempt = null;
    lifecycle.importOutcome = null;
    const pending = lifecycle.pendingWrite;
    if (!mutationMarker(pending) || !pending.payload) return;
    const receiptIdentity: PendingMutation = { key: pending.key, operation: pending.operation,
      ...(pending.undoChangesActuals !== undefined ? { undoChangesActuals: pending.undoChangesActuals } : {}) };
    lifecycle.pendingWrite = receiptIdentity;
    void queueStorage(async () => {
      if (current !== lifecycle || lifecycle.pendingWrite !== receiptIdentity || !lifecycle.refreshToken) return;
      await storeCredential(lifecycle.refreshToken, receiptIdentity, lifecycle.pendingImport);
    }).catch(() => {});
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
          let previousClockReads: Promise<void> | undefined;
          if (account.setupStatus === "COMPLETE") {
            if (lifecycle.lastComplete && lifecycle.lastComplete.timeZone !== account.timeZone) {
              lifecycle.privacyRevision++;
              previousClockReads = lifecycle.cache.cancelQueries({ queryKey: ["finance"] });
            }
            lifecycle.lastComplete = account;
          } else {
            clearDraftOnSetupLoss(lifecycle);
            if (lifecycle.lastComplete) {
              lifecycle.privacyRevision++;
              lifecycle.lastComplete = null;
              lifecycle.cache.removeQueries({ queryKey: ["finance"] });
            }
          }
          publish({ account, accessExpiresAt, busy: false });
          if (previousClockReads) {
            await previousClockReads.catch(() => {});
            if (current === lifecycle && snapshot.account === account) {
              void lifecycle.cache.invalidateQueries({ queryKey: ["finance"] }).catch(() => {});
            }
          }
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
    if (needsSetup) clearDraftOnSetupLoss(lifecycle);
    else lifecycle.tokens = null;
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

  async function refreshFinancialProfile(lifecycle: Lifecycle) {
    await lifecycle.reading;
    assertCurrent(lifecycle);
    await revalidate(true);
    assertCurrent(lifecycle);
    if (snapshot.notice || snapshot.account?.setupStatus !== "COMPLETE") throw new AccountApiError("NETWORK");
    return snapshot.account;
  }

  async function financialRequest<T>(
    lifecycle: Lifecycle, work: (token: string) => Promise<T>, signal?: AbortSignal, write = false,
  ): Promise<T> {
    function activeTokens() {
      assertCurrent(lifecycle);
      if (signal?.aborted || snapshot.account?.setupStatus !== "COMPLETE" ||
          !lifecycle.tokens || Date.parse(lifecycle.tokens.accessTokenExpiresAt) <= now()) throw gone;
      return lifecycle.tokens;
    }

    async function read(sent: Tokens) {
      const revision = lifecycle.privacyRevision;
      const value = await work(sent.accessToken);
      assertCurrent(lifecycle);
      if (!write && (sent !== activeTokens() || revision !== lifecycle.privacyRevision)) throw gone;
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

  function persistPendingWrite(lifecycle: Lifecycle, marker: PendingWrite | null) {
    return queueStorage(async () => {
      assertCurrent(lifecycle);
      if (!lifecycle.refreshToken) throw gone;
      await storeCredential(lifecycle.refreshToken, marker, lifecycle.pendingImport);
      assertCurrent(lifecycle);
      lifecycle.pendingWrite = marker;
    });
  }

  function retryablePayload(lifecycle: Lifecycle) {
    const marker = lifecycle.pendingWrite;
    return lifecycle.writeAttempt?.serialized ?? (mutationMarker(marker) ? marker.payload : undefined);
  }

  async function saveWrite(
    lifecycle: Lifecycle, serialized: string, newMarker: () => PendingWrite, dispatch: DispatchWrite,
  ): Promise<WriteResult> {
    assertCurrent(lifecycle);
    if (lifecycle.savingWrite) return { status: "busy" };
    const previous = lifecycle.pendingWrite;
    if (previous && retryablePayload(lifecycle) !== serialized) return { status: "reconcile" };
    if (snapshot.account?.setupStatus !== "COMPLETE") return { status: "unavailable" };

    lifecycle.savingWrite = true;
    publish({});
    try {
      let marker: PendingWrite;
      try {
        marker = previous ?? newMarker();
        if (!previous) await persistPendingWrite(lifecycle, marker);
      } catch {
        return { status: "storage" };
      }
      assertCurrent(lifecycle);
      const attempt = lifecycle.writeAttempt ?? { serialized, dispatch };
      lifecycle.writeAttempt = attempt;
      let dispatched = false;
      try {
        const result = await financialRequest(lifecycle, (token) => {
          dispatched = true;
          return attempt.dispatch(marker.key, token, lifecycle.abort.signal);
        }, undefined, true);
        assertCurrent(lifecycle);
        lifecycle.writeAttempt = null;
        // A failed marker clear on a confirmed save requires reconciliation on restart, never another write.
        await persistPendingWrite(lifecycle, null).catch(() => {});
        assertCurrent(lifecycle);
        invalidateAfterWrite(lifecycle, marker);
        return { status: "saved", id: result.id };
      } catch (error) {
        assertCurrent(lifecycle);
        const definitive = error instanceof AccountApiError &&
          ([400, 401, 403, 404, 413, 415, 422, 429].includes(error.status ?? 0) || error.code === "STALE_RECORD");
        if (!previous && (!dispatched || definitive)) {
          lifecycle.writeAttempt = null;
          await persistPendingWrite(lifecycle, null).catch(() => {});
          return definitive ? { status: "rejected", error } : { status: "unavailable" };
        }
        if (error instanceof AccountApiError && error.code === "IDEMPOTENCY_CONFLICT") {
          lifecycle.writeAttempt = null;
          return { status: "reconcile" };
        }
        return { status: "uncertain" };
      }
    } finally {
      if (current === lifecycle) {
        lifecycle.savingWrite = false;
        publish({});
      }
    }
  }

  function persistImport(lifecycle: Lifecycle, pending: PendingImport | null) {
    return queueStorage(async () => {
      assertCurrent(lifecycle);
      if (!lifecycle.refreshToken) throw gone;
      await storeCredential(lifecycle.refreshToken, lifecycle.pendingWrite, pending);
      assertCurrent(lifecycle);
      lifecycle.pendingImport = pending;
    });
  }

  async function runImport(lifecycle: Lifecycle, key: string, input?: CsvConfirmInput) {
    assertCurrent(lifecycle);
    if (lifecycle.savingWrite || (input && lifecycle.pendingImport)) return { status: "busy" as const };
    if (snapshot.account?.setupStatus !== "COMPLETE") return { status: "unavailable" as const };
    if (!input && lifecycle.pendingImport?.key !== key) return { status: "unavailable" as const };
    lifecycle.savingWrite = true;
    publish({});
    try {
      if (input) {
        try { await persistImport(lifecycle, { key, draftId: input.draftId }); }
        catch { return { status: "storage" as const }; }
      }
      try {
        const result = await financialRequest(lifecycle, (token) => input
          ? api.confirmCsv(input, key, token, lifecycle.abort.signal)
          : api.reconcileCsv(key, token, lifecycle.abort.signal), undefined, true);
        assertCurrent(lifecycle);
        if (snapshot.account?.setupStatus !== "COMPLETE") return { status: "unavailable" as const };
        lifecycle.importOutcome = result;
        if (result.status === "recorded" && (result.importedCount || result.createdCategoryCount || result.createdSubcategoryCount)) {
          await lifecycle.cache.cancelQueries({ queryKey: ["finance"] });
          if (current === lifecycle && snapshot.account?.setupStatus === "COMPLETE") {
            void lifecycle.cache.invalidateQueries({ queryKey: ["finance"] }).catch(() => {});
          }
        }
        return result;
      } catch (error) {
        return { status: "uncertain" as const, ...(error instanceof AccountApiError && { code: error.code }) };
      }
    } finally {
      if (current === lifecycle) {
        lifecycle.savingWrite = false;
        publish({});
      }
    }
  }

  async function finishImport(lifecycle: Lifecycle) {
    if (!lifecycle.pendingImport || !lifecycle.importOutcome) return;
    if (lifecycle.importOutcome.status === "closed") {
      const { draftId } = lifecycle.pendingImport;
      await financialRequest(lifecycle, (token) => api.modifyCsvDraft("discard", draftId, token, lifecycle.abort.signal)).catch(() => {});
    }
    await persistImport(lifecycle, null);
    lifecycle.importOutcome = null;
    publish({});
  }

  function saveExpense(lifecycle: Lifecycle, input: ExpenseInput, newKey: () => string) {
    const payload = { ...input };
    return saveWrite(lifecycle, JSON.stringify(payload), () => ({ key: newKey(), month: payload.localDate.slice(0, 7) }),
      (key, token, signal) => api.createExpense(payload, key, token, signal));
  }

  function invalidateAfterWrite(lifecycle: Lifecycle, marker: PendingWrite, outcome: "saved" | "recorded" | "closed" = "saved") {
    if (mutationMarker(marker) && marker.operation.startsWith("plan.")) {
      void lifecycle.cache.invalidateQueries({ queryKey: ["finance", "planned"] }).catch(() => {});
      void lifecycle.cache.invalidateQueries({ queryKey: ["finance", "dashboard", "month"] }).catch(() => {});
      if (["plan.generate", "plan.undo", "plan.link", "plan.delete", "plan.update"].includes(marker.operation)) {
        void lifecycle.cache.invalidateQueries({ queryKey: ["finance", "transactions"] }).catch(() => {});
        void lifecycle.cache.invalidateQueries({ queryKey: ["finance", "transaction-detail"] }).catch(() => {});
      }
      // Older pending undo receipts have no origin metadata. Refresh those
      // conservatively. New undo metadata comes from the revision-pinned detail.
      const changesActuals = marker.operation === "plan.generate" || marker.operation === "plan.undo" && marker.undoChangesActuals !== false;
      if (changesActuals) {
        void lifecycle.cache.invalidateQueries({ queryKey: ["finance", "dashboard", "balance"] }).catch(() => {});
      }
      if (changesActuals && outcome !== "closed") {
        cancelInsights(lifecycle.cache);
        void lifecycle.cache.invalidateQueries({ queryKey: insightsQueryKey }).catch(() => {});
      }
      return;
    }
    if (mutationMarker(marker) && marker.operation.startsWith("adjustment.")) {
      void lifecycle.cache.invalidateQueries({ queryKey: ["finance", "dashboard", "balance"] }).catch(() => {});
      void lifecycle.cache.invalidateQueries({ queryKey: ["finance", "adjustments"] }).catch(() => {});
      return;
    }
    if (outcome !== "closed") cancelInsights(lifecycle.cache);
    void lifecycle.cache.invalidateQueries({ queryKey: ["finance"], predicate: ({ queryKey }) =>
      queryKey[1] !== "adjustments" && (outcome !== "closed" || queryKey[1] !== "insights") }).catch(() => {});
  }

  function saveMutation(lifecycle: Lifecycle, input: FinanceMutation, newKey: () => string, undoChangesActuals?: boolean) {
    const serialized = JSON.stringify(input);
    const payload: FinanceMutation = JSON.parse(serialized);
    return saveWrite(lifecycle, serialized, () => ({ key: newKey(), operation: payload.operation,
      ...(payload.operation.startsWith("plan.") ? { payload: serialized } : {}),
      ...(payload.operation === "plan.undo" && undoChangesActuals !== undefined ? { undoChangesActuals } : {}) }),
      (key, token, signal) => api.mutation(payload, key, token, signal));
  }

  async function reconcileWrite(lifecycle: Lifecycle, requested: PendingWrite) {
    assertCurrent(lifecycle);
    const marker = lifecycle.pendingWrite;
    if (snapshot.account?.setupStatus !== "COMPLETE" || lifecycle.savingWrite || marker?.key !== requested.key ||
      mutationMarker(marker) !== mutationMarker(requested) ||
      (mutationMarker(marker) && mutationMarker(requested) &&
        (marker.operation !== requested.operation || marker.payload !== requested.payload))) return false;
    lifecycle.savingWrite = true;
    publish({});
    try {
      const result = await financialRequest(lifecycle, (token) => mutationMarker(marker)
        ? api.reconcileMutation(marker.operation, marker.key, token, lifecycle.abort.signal)
        : api.reconcileExpense(marker.key, token, lifecycle.abort.signal), undefined, true);
      await persistPendingWrite(lifecycle, null);
      lifecycle.writeAttempt = null;
      invalidateAfterWrite(lifecycle, marker, result.status);
      return result;
    } catch {
      return false;
    } finally {
      if (current === lifecycle) {
        lifecycle.savingWrite = false;
        publish({});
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
      pendingExpense: mutationMarker(lifecycle.pendingWrite) ? null : lifecycle.pendingWrite,
      pendingMutation: mutationMarker(lifecycle.pendingWrite) ? lifecycle.pendingWrite : null,
      pendingImport: lifecycle.pendingImport,
      importOutcome: lifecycle.importOutcome,
      savingExpense: lifecycle.savingWrite,
      savingWrite: lifecycle.savingWrite,
      isWriteBusy: () => current !== lifecycle || lifecycle.savingWrite,
      canRetryExpense: (input: ExpenseInput) => lifecycle.writeAttempt?.serialized === JSON.stringify(input),
      saveExpense: (input: ExpenseInput, newKey: () => string) => saveExpense(lifecycle, input, newKey),
      reconcileExpense: (marker: PendingExpense) => reconcileWrite(lifecycle, marker),
      canRetryMutation: (input: FinanceMutation) => retryablePayload(lifecycle) === JSON.stringify(input),
      saveMutation: (input: FinanceMutation, newKey: () => string, undoChangesActuals?: boolean) =>
        saveMutation(lifecycle, input, newKey, undoChangesActuals),
      reconcileMutation: (marker: PendingMutation) => reconcileWrite(lifecycle, marker),
      timeZoneSettings: (signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.timeZoneSettings(token, lifecycle.abort.signal, signal), signal),
      exportCsv: (month: string, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.exportCsv(month, token, lifecycle.abort.signal, signal), signal),
      modifyCsvDraft: (action: Parameters<AccountApi["modifyCsvDraft"]>[0], draftId: string, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.modifyCsvDraft(action, draftId, token, lifecycle.abort.signal, signal), signal),
      uploadCsvChunk: (draftId: string, kind: "file" | "decisions", position: number, bytes: Uint8Array, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.uploadCsvChunk(draftId, kind, position, bytes, token, lifecycle.abort.signal, signal), signal),
      previewCsv: (input: CsvPreviewInput, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.previewCsv(input, token, lifecycle.abort.signal, signal), signal),
      reviewCsv: (input: CsvReviewInput, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.reviewCsv(input, token, lifecycle.abort.signal, signal), signal),
      confirmCsv: (input: CsvConfirmInput, key: string) => runImport(lifecycle, key, input),
      reconcileCsv: (key: string) => runImport(lifecycle, key),
      finishCsv: () => finishImport(lifecycle),
      saveTimeZone: async (timeZone: string, revision: string) => {
        try {
          await financialRequest(lifecycle, (token) => api.saveTimeZone(timeZone, revision, token, lifecycle.abort.signal), undefined, true);
        } catch (error) {
          await refreshFinancialProfile(lifecycle).catch(() => {});
          throw error;
        }
        // A profile request started before the write cannot establish the new clock.
        const account = await refreshFinancialProfile(lifecycle);
        if (account.timeZone !== timeZone) throw new AccountApiError("STALE_RECORD", 409);
      },
      refreshFinancialProfile: () => refreshFinancialProfile(lifecycle),
      plannedMonth: (query: MonthlyPlanQuery, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.plannedMonth(query, token, lifecycle.abort.signal, signal), signal),
      planTemplates: (query: TemplateQuery, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.planTemplates(query, token, lifecycle.abort.signal, signal), signal),
      plannedItem: (query: PlanDetailQuery, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.plannedItem(query, token, lifecycle.abort.signal, signal), signal),
      planCandidates: (query: PlanCandidateQuery, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.planCandidates(query, token, lifecycle.abort.signal, signal), signal),
      dashboard: (signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.dashboard(token, lifecycle.abort.signal, signal), signal),
      dashboardMonth: (month: string, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.dashboardMonth(month, token, lifecycle.abort.signal, signal), signal),
      insights: (query: InsightsQuery, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.insights(query, token, lifecycle.abort.signal, signal), signal),
      dashboardBalance: (range: BalanceRange, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.dashboardBalance(range, token, lifecycle.abort.signal, signal), signal),
      adjustments: (signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.adjustments(token, lifecycle.abort.signal, signal), signal),
      categories: (type?: TransactionType, signal?: AbortSignal, includeArchived = true) =>
        financialRequest(lifecycle, (token) => api.categories(type, token, lifecycle.abort.signal, signal, includeArchived), signal),
      transactions: (filters: TransactionFilters, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.transactions(filters, token, lifecycle.abort.signal, signal), signal),
      transactionDetail: (id: string, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.transactionDetail(id, token, lifecycle.abort.signal, signal), signal),
      categoryDetail: (id: string, signal?: AbortSignal) =>
        financialRequest(lifecycle, (token) => api.categoryDetail(id, token, lifecycle.abort.signal, signal), signal),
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
        if (typeof credential === "string") startLifecycle(credential);
        else startLifecycle(credential.refreshToken,
          ("pendingExpense" in credential ? credential.pendingExpense : "pendingMutation" in credential ? credential.pendingMutation : null) ?? null,
          "pendingImport" in credential ? credential.pendingImport : null);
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
