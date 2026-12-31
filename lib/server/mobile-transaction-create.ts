import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { isMobileUserAllowed } from "@/lib/auth/mobile/enablement";
import { optionalMobileRow, readMobileDatabaseTime, requireSingleMobileWrite, runMobileTransaction } from "@/lib/auth/mobile/lifecycle-store";
import type { MobileTransaction } from "@/lib/auth/mobile/mobile-transaction";
import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import type { FinanceWriteOperation } from "@/lib/validators/mobile-finance";
import type { TransactionInput } from "@/lib/validators/transaction";
import { resolveAccountSetup } from "./account-setup";
import { normalizedTransactionValues, saveTransactionRecord } from "./transaction-records";

export type FinancialWriteIdentity = { userId: string; sessionId: string };
type WriteScope = readonly [string, FinanceWriteOperation, string];
type Receipt = { requestDigest: Uint8Array; transactionId: string } | { requestDigest: null; transactionId: null };
type GuardFailure = { status: "invalid_credential" } | { status: "setup_required" };
type Saved = { status: "saved"; id: string };
type SuccessfulWrite = { status: "created" | "replayed"; id: string };
type ReconcileOutcome = { status: "recorded"; id: string } | { status: "closed" };

async function guardFinance(tx: MobileTransaction, identity: FinancialWriteIdentity, accessDigest: Uint8Array, accountLock: "read" | "write" = "read") {
  const { userId, sessionId } = identity;
  if (!isMobileUserAllowed(userId)) return { status: "invalid_credential" as const };
  const preferences = optionalMobileRow((await tx.query<Parameters<typeof resolveAccountSetup>[0] & { currency: string }>(
    accountLock === "write" ? "lockFinancialAccountForUpdate" : "lockFinancialAccount", [sessionId, userId, accessDigest],
  )).rows);
  if (!preferences) return { status: "invalid_credential" as const };
  const setup = resolveAccountSetup(preferences);
  if (setup.setupStatus !== "COMPLETE") return { status: "setup_required" as const };
  return { status: "ready" as const, timeZone: setup.timeZone, currency: preferences.currency };
}

export function readMobileFinanceRecord<T>(
  identity: FinancialWriteIdentity, accessDigest: Uint8Array, read: (tx: MobileTransaction) => Promise<T>,
) {
  return runMobileTransaction<T | GuardFailure>(async (tx) => {
    const guard = await guardFinance(tx, identity, accessDigest);
    return guard.status === "ready" ? read(tx) : guard;
  });
}

export type LockedFinancialAccount = { userId: string; currency: string; timeZone: string; localDate: string; month: string };

export function readMobileFinanceWithAccount<T>(
  identity: FinancialWriteIdentity, accessDigest: Uint8Array, read: (tx: MobileTransaction, account: LockedFinancialAccount) => Promise<T>,
  accountLock: "read" | "write" = "read",
) {
  return runMobileTransaction<T | GuardFailure>(async (tx) => {
    const guard = await guardFinance(tx, identity, accessDigest, accountLock);
    if (guard.status !== "ready") return guard;
    const localDate = getLocalDateInTimeZone(guard.timeZone, await readMobileDatabaseTime(tx));
    return read(tx, { userId: identity.userId, currency: guard.currency, timeZone: guard.timeZone, localDate, month: localDate.slice(0, 7) });
  });
}

function withMobileWriteScope<T>(
  identity: FinancialWriteIdentity, accessDigest: Uint8Array, operation: FinanceWriteOperation, key: string,
  run: (tx: MobileTransaction, scope: WriteScope, receipt: Receipt | undefined) => Promise<T>,
) {
  const scope: WriteScope = [identity.userId, operation, key];
  const lockId = createHash("sha256").update(JSON.stringify(scope)).digest().readBigInt64BE().toString();
  return runMobileTransaction<T | GuardFailure>(async (tx) => {
    if (!isMobileUserAllowed(identity.userId)) return { status: "invalid_credential" };
    // Closing a key or recording its mutation is linearized before checking any mutable input.
    await tx.query("lockWriteKey", [lockId]);
    const guard = await guardFinance(tx, identity, accessDigest);
    if (guard.status !== "ready") return guard;
    const receipt = optionalMobileRow((await tx.query<Receipt>("readWriteReceipt", scope)).rows);
    if (receipt && !(receipt.requestDigest === null && receipt.transactionId === null) &&
      (!(receipt.requestDigest instanceof Uint8Array) || receipt.requestDigest.length !== 32 || !receipt.transactionId)) {
      throw new Error("Invalid mobile write receipt");
    }
    return run(tx, scope, receipt);
  });
}

export function runMobileFinanceWrite<Failure extends { status: string }>(
  identity: FinancialWriteIdentity, accessDigest: Uint8Array, operation: FinanceWriteOperation, key: string,
  values: readonly unknown[], write: (tx: MobileTransaction) => Promise<Saved | Failure>,
) {
  const digest = createHash("sha256").update(JSON.stringify(values)).digest();
  return withMobileWriteScope<SuccessfulWrite | { status: "conflict" } | Failure>(identity, accessDigest, operation, key,
    async (tx, scope, receipt) => {
      if (receipt) {
        return receipt.requestDigest && timingSafeEqual(receipt.requestDigest, digest)
          ? { status: "replayed", id: receipt.transactionId }
          : { status: "conflict" };
      }
      await tx.query("lockFinanceWrites", [identity.userId]);
      const result = await write(tx);
      if (result.status !== "saved") return result as Failure;
      const { id } = result as Saved;
      // The physical result column predates the operation registry. Each operation stores an ID
      // in its own namespace. Transaction creation always retains its original transaction ID.
      requireSingleMobileWrite(await tx.query("insertWriteReceipt", [...scope, digest, id]));
      return { status: "created", id };
    });
}

export function createMobileTransaction(identity: FinancialWriteIdentity, accessDigest: Uint8Array, key: string, input: TransactionInput) {
  return runMobileFinanceWrite(identity, accessDigest, "transaction.create", key, normalizedTransactionValues(input),
    (tx) => saveTransactionRecord(tx, identity.userId, input));
}

export function reconcileMobileMutation(
  identity: FinancialWriteIdentity, accessDigest: Uint8Array, operation: FinanceWriteOperation, key: string,
) {
  return withMobileWriteScope<ReconcileOutcome>(identity, accessDigest, operation, key, async (tx, scope, receipt) => {
    if (receipt?.transactionId) return { status: "recorded", id: receipt.transactionId };
    if (!receipt) requireSingleMobileWrite(await tx.query("insertWriteReceipt", [...scope, null, null]));
    return { status: "closed" };
  });
}

export function reconcileMobileTransaction(identity: FinancialWriteIdentity, accessDigest: Uint8Array, key: string) {
  return reconcileMobileMutation(identity, accessDigest, "transaction.create", key);
}
