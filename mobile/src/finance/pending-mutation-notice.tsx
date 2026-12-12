import { useState } from "react";
import { Action, Card, Copy } from "@/components/native-ui";
import { useFinance } from "./finance-context";

export function PendingMutationNotice() {
  const { scope } = useFinance();
  const [message, setMessage] = useState("");
  const pending = scope.pendingMutation;
  if (!scope.ready || (!pending && !message)) return null;

  async function reconcile() {
    if (!pending) return;
    setMessage("");
    try {
      const result = await scope.reconcileMutation(pending);
      setMessage(result ? result.status === "recorded" ? "The previous change was recorded."
        : "The previous change was not recorded. You can try again." : "Couldn’t verify the previous change. Try again.");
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
