import "server-only";

import { isMobileExpiryReached } from "./expiry";
import {
  isMobileDatabaseDate, isMobileDatabaseId, optionalMobileRow, readMobileDatabaseTime, runMobileTransaction, type MobileDatabaseFailure,
} from "./lifecycle-store";
import type { MobileTransaction } from "./mobile-transaction";

export const mobileAuthCleanupLimits = { challenges: 50, sessions: 20, refreshHistory: 200 } as const;
export const mobileChallengeCapacity = 500;

export type MobileCleanupResult =
  | { status: "cleaned"; challengesDeleted: number; challengesStored: number; refreshCredentialsDeleted: number; sessionsDeleted: number }
  | MobileDatabaseFailure;

type CleanupCandidate = { id: string; expiresAt: Date };

export async function countStoredChallenges(tx: MobileTransaction): Promise<number> {
  const row = optionalMobileRow((await tx.query<{ count: number }>("countChallengesAtCapacity", [mobileChallengeCapacity])).rows);
  if (!row || !Number.isInteger(row.count) || row.count < 0 || row.count > mobileChallengeCapacity) {
    throw new Error("Invalid mobile challenge capacity");
  }
  return row.count;
}

function expiredIds(rows: CleanupCandidate[], limit: number, now: Date) {
  if (rows.length > limit || rows.some((row) => !row || !isMobileDatabaseId(row.id) || !isMobileDatabaseDate(row.expiresAt))) {
    throw new Error("Invalid mobile cleanup candidates");
  }
  return rows.filter(({ expiresAt }) => isMobileExpiryReached(expiresAt, now)).map(({ id }) => id);
}

export async function cleanExpiredMobileChallenges(tx: MobileTransaction): Promise<number> {
  const { challenges: limit } = mobileAuthCleanupLimits;
  const candidates = await tx.query<CleanupCandidate>("lockExpiredChallenges", [limit]);
  if (candidates.rows.length === 0) return 0;

  const now = await readMobileDatabaseTime(tx);
  const expired = expiredIds(candidates.rows, limit, now);
  if (expired.length === 0) return 0;

  const { rowCount } = await tx.query("deleteExpiredChallenges", [expired, now]);
  if (rowCount > expired.length) throw new Error("Invalid mobile challenge deletion count");
  return rowCount;
}

export function cleanupExpiredMobileAuthRecords(purpose?: "maintenance"): Promise<MobileCleanupResult> {
  return runMobileTransaction<MobileCleanupResult>(async (tx) => {
    const { sessions: sessionBatchSize, refreshHistory: refreshHistoryBatchSize } = mobileAuthCleanupLimits;
    const challengesDeleted = await cleanExpiredMobileChallenges(tx);
    const sessions = await tx.query<CleanupCandidate>("lockExpiredSessions", [sessionBatchSize]);
    const now = await readMobileDatabaseTime(tx);
    const sessionIds = expiredIds(sessions.rows, sessionBatchSize, now);

    let refreshCredentialsDeleted = 0;
    let sessionsDeleted = 0;
    if (sessionIds.length > 0) {
      // The selected parents stay locked through both deletes. Never cascade their history as part of cleanup.
      ({ rowCount: refreshCredentialsDeleted } = await tx.query("deleteRefreshHistory", [sessionIds, refreshHistoryBatchSize]));
      ({ rowCount: sessionsDeleted } = await tx.query("deleteExpiredSessions", [sessionIds, now]));
    }
    if (sessionsDeleted > sessionIds.length || refreshCredentialsDeleted > refreshHistoryBatchSize) {
      throw new Error("Invalid mobile authentication deletion count");
    }

    const challengesStored = await countStoredChallenges(tx);
    return { status: "cleaned", challengesDeleted, challengesStored, refreshCredentialsDeleted, sessionsDeleted };
  }, purpose);
}
