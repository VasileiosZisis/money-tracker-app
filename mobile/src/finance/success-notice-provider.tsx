import type { QueryClient } from "@tanstack/react-query";
import { useIsFocused, useNavigation, useRoute } from "expo-router";
import { createContext, use, useCallback, useEffect, useLayoutEffect, useRef, useState, type PropsWithChildren } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { claimSuccessNotice, dismissSuccessNotice, visibleSuccessNotice, type SuccessDelivery, type SuccessNotice } from "./success-notice";

const displayTime = 6000;
const navigationDeadline = 15000;
type ScopedDelivery = SuccessDelivery & { session: QueryClient };

const SuccessNoticeContext = createContext<{
  delivery?: SuccessDelivery;
  publish: (notice: SuccessNotice) => void;
  claim: (notice: SuccessNotice, route: string, surface: string) => void;
  dismiss: (notice: SuccessNotice) => void;
} | null>(null);

export function SuccessNoticeProvider({ session, enabled, children }: PropsWithChildren<{ session: QueryClient; enabled: boolean }>) {
  const [delivery, setDelivery] = useState<ScopedDelivery>();
  const [previousScope, setPreviousScope] = useState({ session, enabled });
  if (session !== previousScope.session || enabled !== previousScope.enabled) {
    setPreviousScope({ session, enabled });
    if (!enabled || session !== previousScope.session) setDelivery(undefined);
  }
  const scoped = delivery?.session === session ? delivery : undefined;
  const current = enabled ? scoped : undefined;
  const lifetime = scoped?.destination ? current : scoped;
  const announced = useRef<SuccessNotice>(undefined);
  const mountedSession = useRef<QueryClient | undefined>(session);
  useLayoutEffect(() => {
    mountedSession.current = session;
    return () => { mountedSession.current = undefined; };
  }, [session]);

  const publish = useCallback((notice: SuccessNotice) => {
    if (mountedSession.current === session) setDelivery({ session, notice });
  }, [session]);
  const claim = useCallback((notice: SuccessNotice, route: string, surface: string) => {
    setDelivery((previous) => previous?.session === session ? claimSuccessNotice(previous, notice, route, surface) : previous);
  }, [session]);
  const dismiss = useCallback((notice: SuccessNotice) => {
    setDelivery((previous) => dismissSuccessNotice(previous, notice));
  }, []);

  useEffect(() => {
    if (!lifetime) return;
    const { notice } = lifetime;
    if (!lifetime.destination) {
      const expiry = setTimeout(() => dismiss(notice), navigationDeadline);
      return () => clearTimeout(expiry);
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule(duration: number) {
      if (active) timer = setTimeout(() => dismiss(notice), duration);
    }
    if (Platform.OS === "android") {
      void AccessibilityInfo.getRecommendedTimeoutMillis(displayTime).then(schedule, () => schedule(displayTime));
    } else {
      if (Platform.OS === "ios" && announced.current !== notice) {
        announced.current = notice;
        AccessibilityInfo.announceForAccessibilityWithOptions(notice.message, { queue: true });
      }
      schedule(displayTime);
    }
    return () => { active = false; clearTimeout(timer); };
  }, [dismiss, lifetime]);

  return <SuccessNoticeContext.Provider value={{ delivery: current, publish, claim, dismiss }}>{children}</SuccessNoticeContext.Provider>;
}

export function useShowSuccessNotice() {
  const context = use(SuccessNoticeContext);
  const { key } = useRoute();
  const navigation = useNavigation();
  return (message: string) => {
    const stack = navigation.getState();
    if (stack?.routes[stack.index]?.key === key) {
      context?.publish({ message, source: key, target: stack.routes[stack.index - 1]?.key });
    }
  };
}

export function useDestinationSuccessNotice(workspace?: string) {
  const { delivery, claim, dismiss } = use(SuccessNoticeContext) ?? {};
  const { key } = useRoute();
  const focused = useIsFocused();
  const surface = workspace ? `${key}:${workspace}` : key;
  const notice = visibleSuccessNotice(delivery, key, focused, surface);
  useEffect(() => {
    if (notice) claim?.(notice, key, surface);
    else if (delivery?.destination && (delivery.destination === surface ||
        (workspace && delivery.destination.startsWith(`${key}:`)))) {
      dismiss?.(delivery.notice);
    }
  }, [claim, delivery, dismiss, key, notice, surface, workspace]);
  return notice;
}
