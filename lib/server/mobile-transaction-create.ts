import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isMobileUserAllowed } from "@/lib/auth/mobile/enablement";
import { optionalMobileRow, requireSingleMobileWrite, runMobileTransaction } from "@/lib/auth/mobile/lifecycle-store";
import type { MobileTransaction } from "@/lib/auth/mobile/mobile-transaction";
import type { TransactionInput } from "@/lib/validators/transaction";
import { resolveAccountSetup } from "./account-setup";
import { transactionCreateValues, validateTransactionClassification, type TransactionClassificationError } from "./transaction-create";

const operation = "transaction.create";

type WriteIdentity = { userId: string; sessionId: string };
type WriteScope = readonly [string, string, string];
type Receipt = { requestDigest: Uint8Array; transactionId: string } | { requestDigest: null; transactionId: null };
type GuardFailure = { status: "invalid_credential" } | { status: "setup_required" };
type CreateOutcome =
  | { status: "created" | "replayed"; id: string }
  | { status: "conflict" }
  | { status: "invalid_classification"; error: TransactionClassificationError };
type ReconcileOutcome = { status: "recorded"; id: string } | { status: "closed" };

function withMobileWriteScope<T>(
  { userId, sessionId }: WriteIdentity, accessDigest: Uint8Array, key: string,
  run: (tx: MobileTransaction, scope: WriteScope, receipt: Receipt | undefined) => Promise<T>,
) {
  const scope: WriteScope = [userId, operation, key];
  const lockId = createHash("sha256").update(JSON.stringify(scope)).digest().readBigInt64BE().toString();
  return runMobileTransaction<T | GuardFailure>(async (tx) => {
    if (!isMobileUserAllowed(userId)) return { status: "invalid_credential" };
    // Reserve the receipt scope until commit without leaving a row for rejected validation.
    // A lock hash collision can only serialize independent keys. The primary key is authoritative.
    await tx.query("lockWriteKey", [lockId]);
    const preferences = optionalMobileRow((await tx.query<Parameters<typeof resolveAccountSetup>[0]>(
      "lockFinancialAccount", [sessionId, userId, accessDigest],
    )).rows);
    if (!preferences) return { status: "invalid_credential" };
    if (resolveAccountSetup(preferences).setupStatus !== "COMPLETE") return { status: "setup_required" };

    const receipt = optionalMobileRow((await tx.query<Receipt>("readWriteReceipt", scope)).rows);
    if (receipt && !(receipt.requestDigest === null && receipt.transactionId === null) &&
      (!(receipt.requestDigest instanceof Uint8Array) || receipt.requestDigest.length !== 32 || !receipt.transactionId)) {
      throw new Error("Invalid mobile write receipt");
    }
    return run(tx, scope, receipt);
  });
}

export async function createMobileTransaction(
  identity: WriteIdentity, accessDigest: Uint8Array, key: string, input: TransactionInput,
) {
  const { userId } = identity;
  const data = transactionCreateValues(input);
  const amount = data.amount.toFixed(2);
  const digest = createHash("sha256").update(JSON.stringify([
    data.type, amount, data.localDate, data.categoryId, data.subcategoryId, data.source, data.note,
  ])).digest();

  return withMobileWriteScope<CreateOutcome>(identity, accessDigest, key, async (tx, scope, receipt) => {
    if (receipt) {
      return receipt.requestDigest && timingSafeEqual(receipt.requestDigest, digest)
        ? { status: "replayed", id: receipt.transactionId }
        : { status: "conflict" };
    }

    const classification = await validateTransactionClassification(input,
      async () => optionalMobileRow((await tx.query<{ type: TransactionInput["type"] }>(
        "lockOwnedCategoryType", [userId, data.categoryId],
      )).rows)?.type,
      async () => !!optionalMobileRow((await tx.query("lockOwnedSubcategory", [userId, data.categoryId, data.subcategoryId])).rows),
    );
    if (classification) return { status: "invalid_classification", error: classification };

    // Keep the text ID shape accepted by existing web planned-item links.
    const id = "c" + randomBytes(12).toString("hex");
    requireSingleMobileWrite(await tx.query("insertFinancialTransaction", [
      id, userId, data.type, amount, data.localDate, data.categoryId, data.subcategoryId, data.source, data.note,
    ]));
    requireSingleMobileWrite(await tx.query("insertWriteReceipt", [...scope, digest, id]));
    return { status: "created", id };
  });
}

export function reconcileMobileTransaction(identity: WriteIdentity, accessDigest: Uint8Array, key: string) {
  return withMobileWriteScope<ReconcileOutcome>(identity, accessDigest, key, async (tx, scope, receipt) => {
    if (receipt?.transactionId) return { status: "recorded", id: receipt.transactionId };
    if (!receipt) requireSingleMobileWrite(await tx.query("insertWriteReceipt", [...scope, null, null]));
    return { status: "closed" };
  });
}
