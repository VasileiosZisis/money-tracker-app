import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ownedRecordIdSchema } from "@/lib/validators/mobile-finance";

const positionSchema = z.tuple([
  z.boolean(), z.boolean(), z.boolean(),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/),
  ownedRecordIdSchema,
]);
export type CandidatePosition = z.infer<typeof positionSchema>;

function signature(key: Buffer, scope: readonly string[], payload: string) {
  return createHmac("sha256", key).update(JSON.stringify(["cashcontour:plan-candidates:v1", scope, payload])).digest();
}

export function encodePlanCandidateCursor(key: Buffer, scope: readonly string[], position: CandidatePosition) {
  const payload = Buffer.from(JSON.stringify(position)).toString("base64url");
  return payload + "." + signature(key, scope, payload).toString("base64url");
}

export function decodePlanCandidateCursor(key: Buffer, scope: readonly string[], cursor: string) {
  if (!/^[\w-]{1,1400}\.[\w-]{43}$/.test(cursor)) return null;
  const [payload, encoded] = cursor.split(".");
  const bytes = Buffer.from(encoded, "base64url");
  if (bytes.toString("base64url") !== encoded || bytes.length !== 32 || !timingSafeEqual(bytes, signature(key, scope, payload))) return null;
  try {
    const position: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return positionSchema.safeParse(position).data ?? null;
  } catch {
    return null;
  }
}
