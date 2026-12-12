import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { MobileParameter } from "@/lib/auth/mobile/mobile-transaction";
import type { financeMutationStatements } from "./finance-mutation-statements";

export type FinanceStatement = keyof typeof financeMutationStatements;
export type FinanceStore = {
  query<Row extends object = Record<string, unknown>>(statement: FinanceStatement, values?: readonly MobileParameter[]):
    Promise<{ rows: Row[]; rowCount: number }>;
};

export function recordRevision(values: readonly unknown[]) {
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

export function financialRecordId() {
  // Keep the text ID shape accepted by existing web links and validators.
  return "c" + randomBytes(12).toString("hex");
}
