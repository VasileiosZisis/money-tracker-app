import { useState } from "react";
import type { FinanceMutationOperation } from "@/auth/account-api";
import type { FinancialScope } from "@/auth/account-session";
import type { PendingMutation } from "@/auth/session-storage";
import { Action, Card, Copy } from "@/components/native-ui";
import { useFinance } from "./finance-context";

export type ReconcileMutation = FinancialScope["reconcileMutation"];

export function PendingMutationNotice({ onRecorded, verify, recordedMessage }: {
  recordedMessage?: (marker: PendingMutation) => string | undefined;
  verify?: ReconcileMutation;
  onRecorded?: (operation: FinanceMutationOperation, id: string) => void;
}) {
  const { scope } = useFinance();
  const [feedback, setFeedback] = useState<{ key: string; text: string }>();
  const pending = scope.pendingMutation;
  if (pending && feedback && feedback.key !== pending.key) setFeedback(undefined);
  const message = feedback && (!pending || feedback.key === pending.key) ? feedback.text : undefined;
  if (!scope.ready || (!pending && !message)) return null;

  async function reconcile() {
    if (!pending) return;
    setFeedback(undefined);
    try {
      const result = await (verify ?? scope.reconcileMutation)(pending);
      const text = result ? result.status === "recorded" ? recordedMessage?.(pending) ?? "The previous change was recorded."
        : "The previous change was not recorded. You can try again." : "Couldn’t verify the previous change. Try again.";
      setFeedback({ key: pending.key, text });
      if (result && result.status === "recorded") onRecorded?.(pending.operation, result.id);
    } catch {
      // The old scope is leaving the stack.
    }
  }

  return <Card title="Interrupted change">
    {pending && <>
      <Copy>Verify whether the previous change was recorded before submitting another.</Copy>
      <Action label="Verify previous change" onPress={() => void reconcile()} disabled={scope.savingWrite} />
    </>}
    {!!message && <Copy accessibilityLiveRegion="polite">{message}</Copy>}
  </Card>;
}
