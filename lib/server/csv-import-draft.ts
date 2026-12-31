import "server-only";

import { createHash } from "node:crypto";
import { optionalMobileRow, requireSingleMobileWrite, runMobileTransaction } from "@/lib/auth/mobile/lifecycle-store";
import type { MobileTransaction } from "@/lib/auth/mobile/mobile-transaction";
import { readMobileFinanceWithAccount, type FinancialWriteIdentity } from "./mobile-transaction-create";

export const csvChunkBytes = 1024 * 1024;
export const csvChunkCounts = { file: 32, decisions: 8 } as const;
export type CsvChunkKind = keyof typeof csvChunkCounts;
export type CsvIdentity = { identity: FinancialWriteIdentity; accessDigest: Uint8Array };
export type CsvClassification = { id: string; name: string; type: "EXPENSE" | "INCOME"; isArchived: boolean;
  subcategories: { id: string; name: string }[] };

export function lockCsvDraft(tx: MobileTransaction, identity: FinancialWriteIdentity, id: string) {
  return tx.query<{ revision: number }>("lockCsvDraft", [identity.userId, id, identity.sessionId])
    .then(({ rows }) => optionalMobileRow(rows));
}

export async function csvClassifications(tx: MobileTransaction, userId: string) {
  const { rows } = await tx.query<CsvClassification>("readCsvClassifications", [userId]);
  return { categories: rows, version: createHash("sha256").update(JSON.stringify(rows)).digest("hex") };
}

export function modifyCsvDraft(auth: CsvIdentity, id: string, action: "start" | "discard" | "clear_decisions") {
  const { identity, accessDigest } = auth;
  return readMobileFinanceWithAccount(identity, accessDigest, async (tx) => {
    if (action === "discard") {
      await tx.query("deleteOwnedCsvDraft", [identity.userId, identity.sessionId, id]);
    } else if (action === "start") {
      await tx.query("lockFinanceWrites", [identity.userId]);
      await tx.query("replaceCsvDraft", [identity.userId, id]);
      if (!await lockCsvDraft(tx, identity, id)) {
        requireSingleMobileWrite(await tx.query("startCsvDraft", [identity.userId, id, identity.sessionId]));
      }
    } else {
      if (!await lockCsvDraft(tx, identity, id)) return { status: "missing" as const };
      await tx.query("clearCsvDecisions", [identity.userId, id]);
      requireSingleMobileWrite(await tx.query("advanceCsvDraft", [identity.userId, id]));
    }
    return { status: "ok" as const };
  });
}

export function uploadCsvChunk(auth: CsvIdentity, id: string, kind: CsvChunkKind, position: number, bytes: Uint8Array) {
  const { identity, accessDigest } = auth;
  return readMobileFinanceWithAccount(identity, accessDigest, async (tx) => {
    if (!await lockCsvDraft(tx, identity, id)) return { status: "missing" as const };
    const values = [identity.userId, id, kind, position, bytes] as const;
    if ((await tx.query("writeCsvChunk", values)).rowCount === 1) {
      requireSingleMobileWrite(await tx.query("advanceCsvDraft", [identity.userId, id]));
      return { status: "ok" as const };
    }
    return { status: (await tx.query("compareCsvChunk", values)).rowCount === 1 ? "ok" as const : "stale" as const };
  });
}

async function loadChunks(tx: MobileTransaction, userId: string, id: string, kind: CsvChunkKind) {
  const { rows } = await tx.query<{ position: number; content: Uint8Array }>("listCsvChunks", [userId, id, kind]);
  if (!rows.length || rows.some(({ position, content }, index) => position !== index ||
      index < rows.length - 1 && content.byteLength !== csvChunkBytes)) return null;
  return Buffer.concat(rows.map(({ content }) => content));
}

export function readCsvDraft(auth: CsvIdentity, id: string, decisions: boolean) {
  const { identity, accessDigest } = auth;
  return readMobileFinanceWithAccount(identity, accessDigest, async (tx, account) => {
    const draft = await lockCsvDraft(tx, identity, id);
    if (!draft) return { status: "missing" as const };
    const file = await loadChunks(tx, identity.userId, id, "file");
    const choices = decisions ? await loadChunks(tx, identity.userId, id, "decisions") : null;
    if (!file || decisions && !choices) return { status: "missing" as const };
    return { status: "ready" as const, file, choices, revision: draft.revision,
      timeZone: account.timeZone, ...(await csvClassifications(tx, identity.userId)) };
  });
}

export function cleanupCsvDrafts() {
  return runMobileTransaction(async (tx) => ({ status: "cleaned" as const,
    draftsDeleted: (await tx.query("deleteExpiredCsvDrafts")).rowCount }), "maintenance");
}
