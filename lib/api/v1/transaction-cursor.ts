import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { TransactionFilters, TransactionPosition } from "@/lib/server/financial-reads";

type CursorScope = TransactionFilters & { userId: string; limit: number };
const tokenPart = /^[A-Za-z0-9_-]+$/;
export const maxCursorLength = 1536;

export function readTransactionCursorKey() {
  const raw = process.env.MOBILE_TRANSACTION_CURSOR_SECRET;
  if (!raw || raw.length !== 43 || !tokenPart.test(raw)) return null;
  const key = Buffer.from(raw, "base64url");
  return key.length === 32 && key.toString("base64url") === raw ? key : null;
}

function sign(key: Buffer, scope: CursorScope, payload: string) {
  const { userId, month, type, categoryId, subcategoryId, limit } = scope;
  return createHmac("sha256", key)
    .update(JSON.stringify(["cashcontour:transactions:v1", userId, month, type, categoryId, subcategoryId, limit, payload]))
    .digest();
}

export function encodeTransactionCursor(key: Buffer, scope: CursorScope, position: TransactionPosition) {
  const payload = Buffer.from(JSON.stringify([position.localDate, position.createdAt.toISOString(), position.id])).toString("base64url");
  return `v1.${payload}.${sign(key, scope, payload).toString("base64url")}`;
}

export function decodeTransactionCursor(key: Buffer, scope: CursorScope, cursor: string): TransactionPosition | null {
  if (cursor.length > maxCursorLength) return null;
  const [version, payload, signature, extra] = cursor.split(".");
  if (version !== "v1" || !payload || !signature || extra !== undefined ||
      !tokenPart.test(payload) || !tokenPart.test(signature) || signature.length !== 43) return null;
  const bytes = Buffer.from(signature, "base64url");
  if (bytes.length !== 32 || bytes.toString("base64url") !== signature ||
      !timingSafeEqual(bytes, sign(key, scope, payload))) return null;
  try {
    const position: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!Array.isArray(position) || position.length !== 3) return null;
    const [localDate, timestamp, id] = position;
    if (typeof localDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(localDate) ||
        localDate.slice(0, 7) !== scope.month || typeof timestamp !== "string" ||
        typeof id !== "string" || id.length === 0) return null;
    const createdAt = new Date(timestamp);
    if (createdAt.toISOString() !== timestamp) return null;
    return { localDate, createdAt, id };
  } catch {
    return null;
  }
}
