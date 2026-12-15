import { uuid } from "expo";
import { router, usePreventRemove } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Keyboard } from "react-native";
import type { AccountApiError, FinanceMutationOperation } from "@/auth/account-api";
import type { PlanMutation } from "@/auth/planning-contract";
import { Action, Card, Copy, Feedback } from "@/components/native-ui";
import { useFinance } from "./finance-context";
import { PendingMutationNotice } from "./pending-mutation-notice";
import { formatPeriod } from "./format";

export function PendingPlanNotice({ onRecorded }: { onRecorded?: (operation: FinanceMutationOperation, id: string) => void }) {
  const { scope } = useFinance();
  const expense = scope.pendingExpense;
  if (!expense) return <PendingMutationNotice onRecorded={onRecorded} />;
  return <Card title="Interrupted transaction">
    <Copy>Verify the previous transaction for {formatPeriod(expense.month)} before making another financial change.</Copy>
    <Action label="Verify transaction" disabled={scope.savingWrite} onPress={() => router.push("/plan-transaction-recovery")} />
  </Card>;
}

export function closePlanScreen() {
  Keyboard.dismiss();
  if (router.canGoBack()) router.back();
  else router.replace("/planned");
}

export function usePlanSave(close: () => void, dirty = false) {
  const { scope, showExpenseNotice } = useFinance();
  const [message, setMessage] = useState("");
  const [errorFields, setErrorFields] = useState<AccountApiError["fieldErrors"]>();
  const [stale, setStale] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const sending = useRef(false);
  const pending = !!(scope.pendingMutation || scope.pendingExpense);
  const release = usePreventRemove(!leaving && (dirty || scope.savingWrite), ({ repeat }) => {
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    if (sending.current || scope.savingWrite) return;
    Alert.alert("Discard changes?", "Any interrupted submission can still be verified from Planned.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => { setLeaving(true); repeat(); } },
    ]);
  });

  function finish(success: string) {
    setLeaving(true);
    release();
    showExpenseNotice(success);
    close();
  }

  function disabled(command?: PlanMutation) {
    return stale || scope.savingWrite || (pending && (!command || !scope.canRetryMutation(command)));
  }

  async function send(command: PlanMutation, success: string) {
    if (sending.current || disabled(command)) return;
    sending.current = true;
    Keyboard.dismiss();
    setMessage("");
    setErrorFields(undefined);
    try {
      const result = await scope.saveMutation(command, () => uuid.v4());
      switch (result.status) {
        case "saved": finish(success); break;
        case "rejected":
          if (result.error.code === "STALE_RECORD" || result.error.code === "RECORD_NOT_FOUND") {
            setStale(true);
            setMessage("This plan or transaction changed. Review the current details before trying again.");
          } else if (result.error.fieldErrors && Object.keys(result.error.fieldErrors).length) setErrorFields(result.error.fieldErrors);
          else setMessage("The change couldn’t be saved.");
          break;
        case "uncertain":
        case "reconcile": setMessage("The result is unconfirmed. Verify the previous change before making another."); break;
        case "storage": setMessage("The device couldn’t prepare safe recovery. Try again."); break;
        default: setMessage("The change couldn’t be submitted."); break;
      }
    } catch {
      // The financial session can end while the screen is open.
    } finally { sending.current = false; }
  }

  return { send, disabled, stale, pending, finish, errorFields, setErrorFields,
    clear(field: keyof NonNullable<AccountApiError["fieldErrors"]>) {
      if (errorFields?.[field]) setErrorFields({ ...errorFields, [field]: undefined });
    },
    reset() { setStale(false); setMessage(""); },
    feedback: message ? <Feedback text={message} /> : null };
}

export function confirmPlan(title: string, text: string, action: string, confirm: () => void, destructive = false) {
  Alert.alert(title, text, [{ text: "Cancel", style: "cancel" }, {
    text: action, style: destructive ? "destructive" : "default", onPress: confirm,
  }]);
}
