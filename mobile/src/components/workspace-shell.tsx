import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type PropsWithChildren, type ReactNode } from "react";
import {
  AccessibilityInfo, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Rect } from "react-native-svg";

import { Action, Copy, PreviewLabel } from "@/components/native-ui";
import { NativeIcon, type IconName } from "@/components/native-icon";
import { accountCalendar } from "@/finance/calendar-context";
import { useAppearance } from "@/theme/appearance";
import { addDiameter, addTop, drawerEdgeHitSlop, fittedNotch, settleDrawer } from "./shell-geometry";
import { trackHeader, visibleHeader } from "./scroll-direction";

export const workspaces = ["Dashboard", "Transactions", "Categories", "Planned", "Settings", "Insights"] as const;
export type Workspace = typeof workspaces[number];
type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
const Scroll = createContext({ inset: 0, report: (_workspace: Workspace, _event: ScrollEvent) => {} });
const drawerRoutes = [
  ["Transactions", "transactions"], ["Categories", "folder"], ["Planned", "planned"], ["Settings", "settings"],
] as const satisfies readonly [Workspace, IconName][];

export function useWorkspaceScroll(workspace: Workspace) {
  const { report, inset } = use(Scroll);
  return { nativeHeaderInset: inset, scrollEventThrottle: 16, onScroll: (event: ScrollEvent) => report(workspace, event) };
}

const fastEase = Easing.out(Easing.cubic);
const timing = { duration: 250, easing: fastEase, reduceMotion: ReduceMotion.System };
const android = Platform.OS === "android";

function useDrawerPan({ fromOpen, enabled, width, offset, origin, show, finish }: {
  fromOpen: boolean; enabled: boolean; width: number; offset: SharedValue<number>; origin: SharedValue<number>;
  show: () => void; finish: (open: boolean) => void;
}) {
  return useMemo(() => Gesture.Pan().enabled(enabled).failOffsetY([-15, 15]).maxPointers(1)
    .activeOffsetX(fromOpen ? -10 : 10).failOffsetX(fromOpen ? 10 : -10)
    .hitSlop(fromOpen ? 0 : drawerEdgeHitSlop(android))
    .onStart((event) => {
      "worklet";
      cancelAnimation(offset);
      origin.set(offset.get() - event.translationX / width);
      if (!fromOpen) scheduleOnRN(show);
    })
    .onUpdate((event) => {
      "worklet";
      offset.set(Math.max(0, Math.min(1, origin.get() + event.translationX / width)));
    })
    .onEnd((event, success) => {
      "worklet";
      const open = settleDrawer(fromOpen, offset.get(), event.velocityX, !success);
      offset.set(withSpring(open ? 1 : 0,
        { duration: 280, dampingRatio: 1, overshootClamping: true, reduceMotion: ReduceMotion.System },
        (finished) => { if (finished) scheduleOnRN(finish, open); }));
    }), [enabled, finish, fromOpen, offset, origin, show, width]);
}

export function WorkspaceShell({ current, go, add, preview, covered, localDate, pinHeader, notice, feedback, children }: PropsWithChildren<{
  current: Workspace; go: (workspace: Workspace) => void; add: () => void; preview?: boolean; covered?: boolean;
  localDate?: string; pinHeader?: boolean; notice?: string; feedback?: ReactNode;
}>) {
  const { palette } = useAppearance();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const drawerWidth = Math.min(width * 0.84, 336);
  const drawerOffset = useSharedValue(0);
  const drawerOrigin = useSharedValue(0);
  const [drawer, setDrawer] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const calendar = accountCalendar(localDate);
  const stacked = Boolean(calendar && (width < 362 || fontScale > 1.23));
  const [headerHeight, setHeaderHeight] = useState(stacked ? 94 : 54);
  const [collapsed, setCollapsed] = useState<{ workspace: Workspace; value: boolean }>();
  const [activeWorkspace, setActiveWorkspace] = useState(current);
  if (activeWorkspace !== current) {
    setActiveWorkspace(current);
    setCollapsed(undefined);
  }
  const headerOffset = useSharedValue(0);
  const motion = useRef({ workspace: current, state: visibleHeader, maximum: 0 });
  useLayoutEffect(() => {
    motion.current = { workspace: current, state: visibleHeader, maximum: 0 };
  }, [current]);
  const menu = useRef<ComponentRef<typeof View>>(null);
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  const closeButton = useRef<ComponentRef<typeof View>>(null);
  const addButton = useRef<ComponentRef<typeof View>>(null);
  const focusReturn = useRef<"menu" | "destination">("menu");
  const returnToAdd = useRef(false);
  const focusFrame = useRef<number | null>(null);
  const focus = useCallback((target: { current: ComponentRef<typeof View> | ComponentRef<typeof Text> | null }) => {
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = requestAnimationFrame(() => {
      focusFrame.current = null;
      if (target.current) AccessibilityInfo.sendAccessibilityEvent(target.current, "focus");
    });
  }, []);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => { if (mounted) setScreenReader(enabled); });
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReducedMotion(enabled); });
    const reader = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    const reduce = AccessibilityInfo.addEventListener("reduceMotionChanged", setReducedMotion);
    return () => {
      mounted = false;
      reader.remove();
      reduce.remove();
      if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    };
  }, []);
  const report = useCallback((workspace: Workspace, { nativeEvent }: ScrollEvent) => {
    if (workspace !== current || drawer || screenReader || covered || pinHeader) return;
    if (motion.current.workspace !== workspace) motion.current = { workspace, state: visibleHeader, maximum: 0 };
    const before = motion.current.state;
    const maximum = nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height;
    const offset = nativeEvent.contentOffset.y;
    const changed = Math.abs(motion.current.maximum - maximum) > 1;
    const after = changed && maximum >= 32 && offset > 8
      ? { offset: Math.min(offset, maximum), distance: 0, hidden: before.hidden }
      : trackHeader(before, offset, maximum);
    motion.current.state = after;
    motion.current.maximum = maximum;
    if (before.hidden !== after.hidden) setCollapsed({ workspace, value: after.hidden });
  }, [current, drawer, screenReader, covered, pinHeader]);
  const headerVisible = drawer || screenReader || pinHeader || collapsed?.workspace !== current || !collapsed.value;
  useEffect(() => {
    headerOffset.set(withTiming(headerVisible ? 0 : -headerHeight, { ...timing, duration: reducedMotion ? 0 : 155 }));
  }, [headerVisible, headerHeight, headerOffset, reducedMotion]);
  const headerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: headerOffset.get() }] }));
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (drawerOffset.get() - 1) * drawerWidth }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: drawerOffset.get() }));

  useEffect(() => {
    if (covered || !returnToAdd.current) return;
    returnToAdd.current = false;
    if (screenReader) focus(addButton);
  }, [covered, focus, screenReader]);
  const mountDrawer = useCallback(() => { setDrawer(true); }, []);
  const finishOpening = useCallback(() => { if (screenReader) focus(closeButton); }, [focus, screenReader]);
  const finishClosing = useCallback(() => {
    setDrawer(false);
    if (screenReader) focus(focusReturn.current === "destination" ? titleRef : menu);
  }, [focus, screenReader]);
  const tapDrawer = useCallback((open: boolean) => {
    if (open) {
      focusReturn.current = "menu";
      mountDrawer();
    }
    drawerOffset.set(withTiming(open ? 1 : 0, { ...timing, duration: reducedMotion ? 0 : 250 }, (finished) => {
      if (finished) scheduleOnRN(open ? finishOpening : finishClosing);
    }));
  }, [drawerOffset, finishClosing, finishOpening, mountDrawer, reducedMotion]);
  useEffect(() => {
    if (!drawer || covered) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { tapDrawer(false); return true; });
    return () => subscription.remove();
  }, [drawer, covered, tapDrawer]);

  const finishGesture = useCallback((open: boolean) => {
    if (open) finishOpening();
    else finishClosing();
  }, [finishClosing, finishOpening]);
  const pan = { enabled: !covered && !screenReader, width: drawerWidth, offset: drawerOffset, origin: drawerOrigin,
    show: mountDrawer, finish: finishGesture };
  const edgePan = useDrawerPan({ ...pan, fromOpen: false });
  const closePan = useDrawerPan({ ...pan, fromOpen: true });

  function resetHeader(workspace: Workspace) {
    motion.current = { workspace, state: visibleHeader, maximum: 0 };
    setCollapsed(undefined);
  }
  function navigate(workspace: Workspace) {
    resetHeader(workspace);
    go(workspace);
  }

  const notch = fittedNotch(Math.max(150, width - insets.left - insets.right));
  return <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.background }}>
      <View style={{ flex: 1 }} accessibilityElementsHidden={drawer} importantForAccessibility={drawer ? "no-hide-descendants" : "auto"}>
        {preview && <PreviewLabel />}
        <GestureDetector gesture={edgePan}>
          <View style={styles.viewport} collapsable={false}>
            <Scroll.Provider value={{ inset: headerHeight, report }}>{children}</Scroll.Provider>
            <Animated.View pointerEvents={headerVisible ? "auto" : "none"} accessibilityElementsHidden={!headerVisible}
              importantForAccessibility={headerVisible ? "auto" : "no-hide-descendants"}
              onLayout={({ nativeEvent }) => setHeaderHeight(nativeEvent.layout.height)}
              style={[styles.header, { backgroundColor: palette.surface, borderColor: palette.border }, headerStyle]}>
              <View style={[styles.headerRow, stacked && { flexWrap: "wrap" }]}>
                <Pressable ref={menu} accessibilityRole="button" accessibilityLabel="Open workspace menu" onPress={() => tapDrawer(true)} style={styles.menu}>
                  <NativeIcon name="menu" color={palette.foreground} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text ref={titleRef} accessible accessibilityRole="header" style={{ fontSize: 21, fontFamily: "Inter_600SemiBold", color: palette.foreground }}>{current}</Text>
                </View>
                {!!calendar && <View accessible accessibilityLabel={`${calendar.monthName}, ${calendar.daysLabel}`}
                  style={[styles.calendar, stacked && styles.calendarWrapped]}>
                  <Copy variant="label">{calendar.monthName}</Copy>
                  <Copy variant="small" tone="mutedForeground">{calendar.daysLabel}</Copy>
                </View>}
              </View>
            </Animated.View>
            {!!notice && <View pointerEvents="none" style={[styles.notice, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Copy variant="small" accessibilityLiveRegion="polite" tone="success">{notice}</Copy>
            </View>}
            {feedback && <View pointerEvents="none" style={styles.feedback}>{feedback}</View>}
          </View>
        </GestureDetector>
        <View style={{ paddingBottom: Math.max(insets.bottom, 4), backgroundColor: palette.background }}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
            <Svg width="100%" height="100%">
              <Path d={notch.fill} fill={palette.surface} />
              <Path d={notch.edge} stroke={palette.border} strokeWidth={0.75} fill="none" />
            </Svg>
          </View>
          <View style={styles.navigation}>
            {(["Dashboard", "add", "Insights"] as const).map((destination) => {
              if (destination === "add") {
                return <Pressable key={destination} ref={addButton} onPress={() => {
                  returnToAdd.current = true;
                  resetHeader(current);
                  add();
                }} accessibilityRole="button" accessibilityLabel="Add transaction" style={styles.addTarget}>
                  <View style={[styles.add, { backgroundColor: palette.primary, boxShadow: palette.shadow }]}>
                    <NativeIcon name="add" color={palette.primaryForeground} size={26} />
                  </View>
                  <Copy variant="small" tone="primary">Add</Copy>
                </Pressable>;
              }
              const selected = current === destination;
              return <Pressable key={destination} onPress={() => navigate(destination)} accessibilityRole="tab"
                accessibilityState={{ selected }} style={styles.destination}>
                <View style={styles.navIcon}>
                  {selected && <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" accessible={false}>
                    <Rect width="100%" height="100%" rx={12.5} fill={palette.accent} />
                  </Svg>}
                  <NativeIcon name={destination === "Dashboard" ? "dashboard" : "insights"} color={selected ? palette.primary : palette.mutedForeground} />
                </View>
                <Copy variant="small" tone={selected ? "primary" : "mutedForeground"} style={{ textAlign: "center" }}>{destination}</Copy>
              </Pressable>;
            })}
          </View>
        </View>
      </View>
    </SafeAreaView>
    <View pointerEvents={drawer ? "auto" : "none"} accessibilityElementsHidden={!drawer}
      importantForAccessibility={drawer ? "auto" : "no-hide-descendants"} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }, scrimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => tapDrawer(false)} accessible={false} importantForAccessibility="no" />
      </Animated.View>
      <GestureDetector gesture={closePan}>
        <Animated.View style={[styles.panel, { width: drawerWidth, backgroundColor: palette.surface }, panelStyle]}>
          <SafeAreaView accessibilityViewIsModal edges={["top", "bottom", "left"]} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={styles.drawerContent}>
              <View style={[styles.drawerIdentity, { borderColor: palette.border }]}>
                <View style={[styles.avatar, { backgroundColor: palette.accent }]}>
                  {preview ? <Copy variant="label" tone="primary">AL</Copy> : <NativeIcon name="account" color={palette.primary} />}
                </View>
                <Copy accessibilityRole="header" variant="heading" style={{ flex: 1 }}>{preview ? "Alex Lane" : "CashContour account"}</Copy>
                <Action label="Close menu" icon="close" kind="icon" onPress={() => tapDrawer(false)}
                  controlRef={(view) => { closeButton.current = view; }} />
              </View>
              {drawerRoutes.map(([name, icon]) => <Pressable key={name} accessibilityRole="button"
                accessibilityState={{ selected: name === current }} onPress={() => {
                  focusReturn.current = "destination";
                  navigate(name);
                  tapDrawer(false);
                }}
                style={({ pressed }) => [styles.drawerLink, (name === current || pressed) && { backgroundColor: palette.accent }]}>
                <NativeIcon name={icon} color={name === current ? palette.primary : palette.mutedForeground} />
                <Copy variant="label" tone={name === current ? "primary" : "foreground"} style={{ flex: 1 }}>{name}</Copy>
              </Pressable>)}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </GestureDetector>
    </View>
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  viewport: { flex: 1, overflow: "hidden" },
  header: { position: "absolute", left: 0, right: 0, top: 0, zIndex: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  feedback: { position: "absolute", bottom: 12, left: 16, right: 16, zIndex: 3 },
  notice: { position: "absolute", bottom: 12, left: 16, right: 16, zIndex: 3, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  headerRow: { flexDirection: "row", alignItems: "center", paddingRight: 16, paddingLeft: 7, gap: 5, minHeight: 54 },
  menu: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  calendar: { alignItems: "flex-end", marginLeft: 4, paddingVertical: 5 },
  calendarWrapped: { width: "100%", flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", paddingLeft: 10, gap: 4 },
  navigation: { flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 5 },
  destination: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", paddingVertical: 4, gap: 1 },
  navIcon: { width: 42, height: 25, alignItems: "center", justifyContent: "center" },
  addTarget: { width: 74, minHeight: 78, alignItems: "center", paddingTop: addTop, paddingBottom: 3, gap: 2 },
  add: { width: addDiameter, height: addDiameter, borderRadius: addDiameter / 2, alignItems: "center", justifyContent: "center" },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  panel: { flex: 1 },
  drawerContent: { padding: 14, gap: 4 },
  drawerIdentity: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 14, marginBottom: 7, borderBottomWidth: StyleSheet.hairlineWidth },
  drawerLink: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 13, paddingVertical: 8, minHeight: 48, borderRadius: 9 },
});
