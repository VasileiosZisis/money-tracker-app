import { useState } from "react";
import {
  ActivityIndicator, Linking, Pressable, StyleSheet, Text, View,
} from "react-native";

import { useAccountGate } from "@/auth/account-gate";
import type { AccountSession } from "@/auth/account-session";
import type { colors } from "@/theme/colors";

type Palette = typeof colors.light | typeof colors.dark;

const notices = {
  connectivity: "CashContour couldn’t connect. Check your connection and try again.",
  "signin-failed": "Google sign-in couldn’t be completed. Try again.",
  "web-account-required": "Sign in with the Google account you already use for CashContour.",
  "session-ended": "Your session ended. Sign in with Google again.",
  "storage-unavailable": "This device couldn’t access secure sign-in storage. Unlock your device and try again.",
  "revocation-unconfirmed": "You signed out on this device. CashContour couldn’t confirm server sign-out.",
  "refresh-uncertain": "CashContour couldn’t confirm the session refresh. Try again or sign in again.",
};

function Action({ label, onPress, palette, disabled, secondary }: {
  label: string;
  onPress: () => void;
  palette: Palette;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, {
        backgroundColor: secondary ? palette.background : palette.primary,
        borderColor: palette.primary,
        opacity: disabled || pressed ? 0.62 : 1,
      }]}
    >
      <Text style={[styles.buttonLabel, { color: secondary ? palette.primary : palette.primaryForeground }]}>{label}</Text>
    </Pressable>
  );
}

export function AccountScreen({ session, setupUrl, palette }: {
  session: AccountSession;
  setupUrl: string;
  palette: Palette;
}) {
  const state = useAccountGate(session);
  const [setupHelp, setSetupHelp] = useState<"opened" | "failed" | null>(null);
  const { phase, account, busy, notice } = state;
  const message = typeof notice === "object" && notice
    ? `Too many attempts. Try again in ${notice.retryAfterSeconds} seconds.`
    : notice ? notices[notice] : null;

  async function openSetup() {
    try {
      await Linking.openURL(setupUrl);
      if (session.getSnapshot().account === account) setSetupHelp("opened");
    } catch {
      if (session.getSnapshot().account === account) setSetupHelp("failed");
    }
  }

  return (
    <View style={styles.content}>
      {phase === "session" && account && (
        <View style={[styles.details, { borderColor: palette.mutedForeground }]}>
          <Text accessibilityRole="header" style={[styles.heading, { color: palette.foreground }]}>Your account</Text>
          <Text style={{ color: palette.foreground }}>Currency: {account.currency}</Text>
          <Text style={{ color: palette.foreground }}>Time zone: {account.timeZone ?? "Awaiting confirmation"}</Text>
          <Text style={{ color: palette.foreground }}>
            Setup: {account.setupStatus === "COMPLETE" ? "Complete" :
              account.setupStatus === "TIME_ZONE_REQUIRED" ? "Confirm your time zone" : "Setup required"}
          </Text>
        </View>
      )}
      {busy && (
        <View style={styles.status} accessibilityLiveRegion="polite">
          <ActivityIndicator color={palette.primary} />
          <Text style={{ color: palette.mutedForeground }}>
            {phase === "starting" ? "Restoring sign-in…" : phase === "signing-in" ? "Signing in…" :
              phase === "signed-out" ? "Signing out…" : "Checking your account…"}
          </Text>
        </View>
      )}
      {message && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: palette.foreground }]}>{message}</Text>}
      {phase === "starting" && !busy &&
        <Action label="Try again" onPress={() => void session.start()} palette={palette} />}
      {(phase === "signed-out" || phase === "signing-in") &&
        <Action label="Sign in with Google" onPress={() => void session.signIn()} palette={palette} disabled={busy} />}
      {phase === "session" && (
        <>
          {account && account.setupStatus !== "COMPLETE" && (
            <>
              <Text style={[styles.note, { color: palette.mutedForeground }]}>
                Sign in to the same CashContour account in your browser to finish setup.
              </Text>
              <Action label="Open account setup" onPress={() => void openSetup()} palette={palette} />
              {setupHelp && (
                <Text accessibilityLiveRegion="polite" style={[styles.note, { color: palette.mutedForeground }]}>
                  {setupHelp === "opened" ? "Return here when you’re done to check your setup." : "Couldn’t open the browser. Try again."}
                </Text>
              )}
            </>
          )}
          <Action label={account ? "Refresh account" : "Try again"} onPress={() => void session.revalidate(true)}
            palette={palette} disabled={busy} secondary={Boolean(account)} />
          <Action label="Sign out" onPress={() => { setSetupHelp(null); void session.signOut(); }}
            palette={palette} secondary />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: "stretch", gap: 12, marginTop: 24 },
  details: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 18, gap: 9 },
  heading: { fontSize: 20, fontWeight: "600", marginBottom: 4 },
  status: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 32 },
  note: { textAlign: "center", fontSize: 15 },
  action: { borderWidth: 1, borderRadius: 12, minHeight: 48, padding: 12, alignItems: "center", justifyContent: "center" },
  buttonLabel: { fontSize: 16, fontWeight: "600", textAlign: "center" },
});
