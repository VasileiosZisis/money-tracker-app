import Constants from "expo-constants";
import { isRunningInExpoGo } from "expo";
import { fetch } from "expo/fetch";
import { createContext, type ReactNode, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { createAccountApi } from "./account-api";
import { createAccountSession, type AccountSession } from "./account-session";
import { requestGoogleIdToken } from "./google-sign-in";
import { createSecureSessionStorage } from "./secure-session-storage";

function getAccountGate() {
  const settings = Constants.expoConfig?.extra?.mobileAccount;
  if (isRunningInExpoGo() || !settings?.origin || !settings.webClientId ||
      (Platform.OS !== "android" && (Platform.OS !== "ios" || !settings.iosClientId))) return null;
  const origin: string = settings.origin;
  return {
    setupUrl: origin + "/setup",
    session: createAccountSession(
      createAccountApi(origin, fetch),
      createSecureSessionStorage(origin),
      (nonce) => requestGoogleIdToken({
        webClientId: settings.webClientId,
        iosClientId: Platform.OS === "ios" ? settings.iosClientId : null,
      }, nonce),
    ),
  };
}

const AccountGateContext = createContext<ReturnType<typeof getAccountGate>>(null);

export function AccountGateProvider({ children }: { children: ReactNode }) {
  const [gate] = useState(getAccountGate);
  return <AccountGateContext.Provider value={gate}>{children}</AccountGateContext.Provider>;
}

export function useConfiguredAccountGate() {
  return useContext(AccountGateContext);
}

export function useAccountGate(session: AccountSession) {
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);

  useEffect(() => {
    void session.start();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void session.revalidate();
    });
    return () => subscription.remove();
  }, [session]);

  useEffect(() => {
    if (!state.accessExpiresAt) return;
    const timeout = setTimeout(() => {
      void session.revalidate();
    }, Math.max(0, state.accessExpiresAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [session, state.accessExpiresAt]);

  const account = state.account;
  useEffect(() => {
    if (!account?.timeZone) return;
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: account.timeZone,
      year: "numeric", month: "2-digit", day: "2-digit",
    });
    const initialDate = formatter.format();
    const interval = setInterval(() => {
      if (AppState.currentState === "active" && formatter.format() !== initialDate) void session.revalidate();
    }, 60_000);
    return () => clearInterval(interval);
  }, [account, session]);

  return state;
}
