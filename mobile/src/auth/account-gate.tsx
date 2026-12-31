import Constants from "expo-constants";
import { isRunningInExpoGo } from "expo";
import { fetch } from "expo/fetch";
import { createContext, type ReactNode, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { formatAccountDate } from "../finance/format";
import { sweepCsvFiles } from "../finance/csv-files";
import { createAccountApi } from "./account-api";
import { createAccountSession, insightsQueryKey, type AccountSession } from "./account-session";
import { requestGoogleIdToken } from "./google-sign-in";
import { createSecureSessionStorage } from "./secure-session-storage";

function getAccountGate() {
  const settings = Constants.expoConfig?.extra?.mobileAccount;
  if (isRunningInExpoGo() || !settings?.origin || !settings.webClientId ||
      (Platform.OS !== "android" && (Platform.OS !== "ios" || !settings.iosClientId))) return null;
  const origin: string = settings.origin;
  return {
    setupUrl: origin + "/setup",
    insightsUrl: origin + "/insights",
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

type ConfiguredGate = NonNullable<ReturnType<typeof getAccountGate>>;
const AccountGateContext = createContext<(ConfiguredGate & { state: ReturnType<AccountSession["getSnapshot"]> }) | null>(null);

function ConfiguredAccountGate({ gate, children }: { gate: ConfiguredGate; children: ReactNode }) {
  const state = useAccountGate(gate.session);
  return <AccountGateContext.Provider value={{ ...gate, state }}>{children}</AccountGateContext.Provider>;
}

export function AccountGateProvider({ children }: { children: ReactNode }) {
  const [gate] = useState(getAccountGate);
  return gate ? <ConfiguredAccountGate gate={gate}>{children}</ConfiguredAccountGate> : children;
}

export function useConfiguredAccountGate() {
  return useContext(AccountGateContext);
}

export function useAccountGate(session: AccountSession) {
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);

  useEffect(() => {
    void session.start();
    void sweepCsvFiles().catch(() => {});
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") {
        void sweepCsvFiles().catch(() => {});
        void session.revalidate().then(() => {
          const scope = session.getFinancialScope();
          if (scope?.ready) {
            return scope.cache.cancelQueries({ queryKey: insightsQueryKey })
              .then(() => scope.cache.invalidateQueries({ queryKey: ["finance"] }));
          }
        });
      }
    });
    return () => subscription.remove();
  }, [session]);

  useEffect(() => {
    if (state.account?.setupStatus !== "COMPLETE") void sweepCsvFiles().catch(() => {});
  }, [state.account?.setupStatus, state.phase]);

  useEffect(() => {
    if (!state.accessExpiresAt) return;
    const timeout = setTimeout(() => {
      void session.revalidate();
    }, Math.max(0, state.accessExpiresAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [session, state.accessExpiresAt]);

  const account = state.account;
  useEffect(() => {
    if (!account?.timeZone || !account.localDate) return;
    let formatter;
    try {
      formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
        timeZone: account.timeZone,
        year: "numeric", month: "2-digit", day: "2-digit",
      });
    } catch {
      // Older device time-zone data can fall back to foreground revalidation.
      return;
    }
    const interval = setInterval(() => {
      if (AppState.currentState === "active" && formatAccountDate(formatter) !== account.localDate) {
        void session.revalidate();
      }
    }, 60_000);
    return () => clearInterval(interval);
  }, [account, session]);

  return state;
}
