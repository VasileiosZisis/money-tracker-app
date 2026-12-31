import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { AccountApiError, type TimeZoneSettings } from "@/auth/account-api";
import { Action, Card, Copy, Feedback, usePicker } from "@/components/native-ui";
import { useFinance } from "@/finance/finance-context";

type Attempt = { current: TimeZoneSettings; next: string };

export function TimeZoneSettingsCard() {
  const { account, scope } = useFinance();
  const picker = usePicker();
  const [draft, setDraft] = useState<Attempt>();
  const [uncertain, setUncertain] = useState<Attempt>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const focused = useRef(false);
  const picking = useRef<AbortController | null>(null);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; picking.current?.abort(); };
  }, []));

  async function run(work: () => Promise<void>) {
    if (running.current || !scope.ready) return;
    running.current = true;
    setBusy(true);
    setMessage(undefined);
    try { await work(); } finally { running.current = false; setBusy(false); }
  }

  function choose() {
    void run(async () => {
      const request = new AbortController();
      picking.current = request;
      try {
        const current = await scope.timeZoneSettings(request.signal);
        if (request.signal.aborted || !focused.current) return;
        picker.open({ title: "Account time zone", selected: draft?.next ?? current.timeZone, ordered: true,
          options: current.choices.map((zone) => ({ id: zone, label: zone })),
          choose: (next) => setDraft(next === current.timeZone ? undefined : { current, next }),
        });
      } catch {
        if (!request.signal.aborted) setMessage("Could not load time zones. Try again when you’re connected.");
      } finally { picking.current = null; }
    });
  }

  function save(attempt: Attempt) {
    void run(async () => {
      try {
        await scope.saveTimeZone(attempt.next, attempt.current.revision);
        setDraft(undefined);
        setUncertain(undefined);
        setMessage("Account time zone saved.");
      } catch (error) {
        if (error instanceof AccountApiError && error.code === "STALE_RECORD") {
          setDraft(undefined);
          setUncertain(undefined);
          setMessage("The account changed. Select a time zone again to review the current setting.");
        } else if (error instanceof AccountApiError && error.status && error.status < 500 && error.code !== "INVALID_RESPONSE") {
          setMessage("Could not save your time zone. Review your selection and try again.");
        } else {
          setUncertain(attempt);
          setMessage("The save could not be confirmed. Check the current time zone before trying again.");
        }
      }
    });
  }

  function check(attempt: Attempt) {
    void run(async () => {
      try {
        const current = await scope.timeZoneSettings();
        const profile = await scope.refreshFinancialProfile();
        if (profile.timeZone !== current.timeZone) {
          setMessage("The account changed during the check. Check the current time zone again.");
          return;
        }
        setUncertain(undefined);
        if (current.timeZone === attempt.next) {
          setDraft(undefined);
          setMessage("Your account now uses the selected time zone.");
        } else if (current.revision === attempt.current.revision) {
          setMessage("The previous time zone is still current. You can try Save again.");
        } else {
          setDraft(undefined);
          setMessage("The account changed. Select a time zone again to review the current setting.");
        }
      } catch {
        setMessage("Could not check the current time zone. Try again when you’re connected.");
      }
    });
  }

  return <Card title="Account time zone">
    <Copy tone="mutedForeground">Sets today and the month boundary for your transactions, planned items, and forecasts on all devices.</Copy>
    {scope.ready && <>
      <Copy>Current · {account.timeZone}</Copy>
      <Action kind="selector" label={draft?.next ?? account.timeZone ?? "Select a time zone"} fieldLabel="Time zone"
        disabled={busy || !!uncertain} onPress={choose} />
      {draft && !uncertain && <View style={{ gap: 8 }}>
        <Action label="Save time zone" kind="primary" disabled={busy} onPress={() => save(draft)} />
        <Action label="Cancel change" kind="text" disabled={busy} onPress={() => { setDraft(undefined); setMessage(undefined); }} />
      </View>}
      {uncertain && <Action label="Check current time zone" disabled={busy} onPress={() => check(uncertain)} />}
      {busy && <Feedback text="Checking account time zone…" busy />}
      {!!message && <Feedback text={message} />}
      {picker.sheet}
    </>}
  </Card>;
}
