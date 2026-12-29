import { uuid } from "expo";
import { router, useFocusEffect, usePreventRemove } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, Keyboard } from "react-native";
import type { AccountApiError } from "@/auth/account-api";
import type { PlanMutation } from "@/auth/planning-contract";
import type { PendingMutation } from "@/auth/session-storage";
import { Action, Card, Copy, Feedback } from "@/components/native-ui";
import { useFinance } from "./finance-context";
import { PendingMutationNotice, type ReconcileMutation } from "./pending-mutation-notice";
import { formatPeriod } from "./format";
import { planReceiptFeedback, recordedPlanMessage, type PlanDetailTarget, type SubmittedPlan } from "./plan-receipt";
import { useShowSuccessNotice } from "./success-notice-provider";

export function PendingPlanNotice({ verify, open }: { verify?: ReconcileMutation; open?: (navigate: () => void) => void }) {
  const { scope } = useFinance();
  const expense = scope.pendingExpense;
  if (!expense) return <PendingMutationNotice verify={verify} recordedMessage={planReceiptFeedback} />;
  return <Card title="Interrupted transaction">
    <Copy>Verify the previous transaction for {formatPeriod(expense.month)} before making another financial change.</Copy>
    <Action label="Verify transaction" disabled={scope.savingWrite} onPress={() => {
      const navigate = () => router.push("/plan-transaction-recovery");
      if (open) open(navigate);
      else if (!scope.isWriteBusy()) navigate();
    }} />
  </Card>;
}

export function closePlanScreen() {
  Keyboard.dismiss();
  if (router.canGoBack()) router.back();
  else router.replace("/planned");
}

export function usePlanSave(close: () => void, { dirty = false, active = true, detail, onBack }: {
  dirty?: boolean; active?: boolean; detail?: PlanDetailTarget; onBack?: () => void;
} = {}) {
  const { scope } = useFinance();
  const showSuccess = useShowSuccessNotice();
  const [message, setMessage] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [errorFields, setErrorFields] = useState<AccountApiError["fieldErrors"]>();
  const [stale, setStale] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const inFlight = useRef(false);
  const departing = useRef(false);
  const submitted = useRef<SubmittedPlan>(undefined);
  const pending = !!(scope.pendingMutation || scope.pendingExpense);
  const busy = scope.savingWrite || verifying || leaving;

  useFocusEffect(useCallback(() => {
    departing.current = false;
  }, []));

  function isBusy() {
    return inFlight.current || departing.current || scope.isWriteBusy();
  }

  const release = usePreventRemove(active && !leaving, ({ repeat }) => {
    if (inFlight.current || scope.isWriteBusy()) return;
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    const leave = () => {
      departing.current = true;
      if (onBack) onBack();
      else { setLeaving(true); repeat(); }
    };
    if (!dirty) { leave(); return; }
    confirmPlan("Discard changes?", "Any interrupted submission can still be verified from Planned.", "Discard", () => {
      if (isBusy()) return;
      leave();
    }, true);
  });

  function finish(success: string) {
    departing.current = true;
    setLeaving(true);
    release();
    showSuccess(success);
    close();
  }

  function disabled(command?: PlanMutation) {
    return stale || busy || (pending && (!command || !scope.canRetryMutation(command)));
  }

  async function send(command: PlanMutation, success: string, undoChangesActuals?: boolean) {
    if (isBusy() || disabled(command)) return;
    inFlight.current = true;
    Keyboard.dismiss();
    setMessage("");
    setUncertain(false);
    setErrorFields(undefined);
    try {
      const payload = JSON.stringify(command);
      const marker = scope.pendingMutation;
      if (marker?.payload === payload) submitted.current = { payload, key: marker.key, success };
      const result = await scope.saveMutation(command, () => {
        const key = uuid.v4();
        submitted.current = { payload, key, success };
        return key;
      }, undoChangesActuals);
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
        case "reconcile": setUncertain(true); break;
        case "storage": setMessage("The device couldn’t prepare safe recovery. Try again."); break;
        default: setMessage("The change couldn’t be submitted."); break;
      }
    } catch {
      // The financial session can end while the screen is open.
    } finally { inFlight.current = false; }
  }

  const verify: ReconcileMutation = async (marker: PendingMutation) => {
    if (isBusy()) return false;
    inFlight.current = true;
    setVerifying(true);
    try {
      const success = recordedPlanMessage(marker, submitted.current, detail);
      const result = await scope.reconcileMutation(marker);
      if (result) {
        setUncertain(false);
        if (result.status === "recorded" && success) finish(success);
        if (submitted.current?.key === marker.key) submitted.current = undefined;
      }
      return result;
    } finally {
      inFlight.current = false;
      setVerifying(false);
    }
  };

  function open(navigate: () => void) {
    if (isBusy()) return;
    departing.current = true;
    navigate();
  }

  const feedback = message || (uncertain && pending ? "The result is unconfirmed. Verify the previous change before making another." : "");
  return { send, disabled, stale, pending, busy, isBusy, verify, open, errorFields, setErrorFields,
    requestClose() { if (!isBusy()) close(); },
    clear(field: keyof NonNullable<AccountApiError["fieldErrors"]>) {
      if (errorFields?.[field]) setErrorFields({ ...errorFields, [field]: undefined });
    },
    reset() { setStale(false); setMessage(""); },
    feedback: feedback ? <Feedback text={feedback} /> : null };
}

export function confirmPlan(title: string, text: string, action: string, confirm: () => void, destructive = false) {
  Alert.alert(title, text, [{ text: "Cancel", style: "cancel" }, {
    text: action, style: destructive ? "destructive" : "default", onPress: confirm,
  }]);
}
