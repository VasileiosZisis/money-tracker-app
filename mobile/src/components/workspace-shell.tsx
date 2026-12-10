import { createContext, use, useCallback, useEffect, useRef, useState, type ComponentRef, type PropsWithChildren } from "react";
import {
  AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Action, Copy, PreviewLabel } from "@/components/native-ui";
import { useAppearance } from "@/theme/appearance";
import { trackHeader, visibleHeader } from "./scroll-direction";

export const workspaces = ["Dashboard", "Transactions", "Categories", "Planned", "Settings", "Insights"] as const;
export type Workspace = typeof workspaces[number];
type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
const Scroll = createContext<(workspace: Workspace, event: ScrollEvent) => void>(() => undefined);
const drawerRoutes = ["Transactions", "Categories", "Planned", "Settings"] as const;

export function useWorkspaceScroll(workspace: Workspace) {
  const report = use(Scroll);
  return { scrollEventThrottle: 16, onScroll: (event: ScrollEvent) => report(workspace, event) };
}

function NavIcon({ type, color }: { type: "Dashboard" | "Insights" | "menu" | "add"; color: string }) {
  return <View importantForAccessibility="no-hide-descendants" style={{
    width: 23, height: 22, alignItems: "center", justifyContent: "center",
  }}>
    {type === "menu" && [0, 1, 2].map((n) => <View key={n} style={{ backgroundColor: color, width: 19, height: 2, marginVertical: 2, borderRadius: 1 }} />)}
    {type === "add" && <>
      <View style={{ backgroundColor: color, width: 20, height: 2, borderRadius: 1 }} />
      <View style={{ backgroundColor: color, width: 2, height: 20, borderRadius: 1, position: "absolute" }} />
    </>}
    {type === "Dashboard" && <View style={{ width: 19, height: 17, borderWidth: 1.5, borderColor: color, borderRadius: 3, justifyContent: "center", padding: 3, gap: 3 }}>
      <View style={{ backgroundColor: color, height: 1.5 }} /><View style={{ backgroundColor: color, height: 1.5, width: 7 }} />
    </View>}
    {type === "Insights" && <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
      {[8, 15, 11].map((height) => <View key={height} style={{ borderColor: color, borderWidth: 1.5, borderRadius: 1, width: 5, height }} />)}
    </View>}
  </View>;
}

export function WorkspaceShell({ current, go, add, preview, covered, children }: PropsWithChildren<{
  current: Workspace; go: (workspace: Workspace) => void; add: () => void; preview?: boolean; covered?: boolean;
}>) {
  const { palette } = useAppearance();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [drawer, setDrawer] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const [collapsed, setCollapsed] = useState<{ workspace: Workspace; value: boolean }>();
  const motion = useRef({ workspace: current, state: visibleHeader, maximum: 0 });
  const menu = useRef<ComponentRef<typeof View>>(null);
  const closeButton = useRef<ComponentRef<typeof View>>(null);
  const addButton = useRef<ComponentRef<typeof View>>(null);
  const returnToAdd = useRef(false);
  const focusFrame = useRef<number | null>(null);
  const focus = useCallback((target: typeof menu) => {
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = requestAnimationFrame(() => {
      focusFrame.current = null;
      if (target.current) AccessibilityInfo.sendAccessibilityEvent(target.current, "focus");
    });
  }, []);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => { if (mounted) setScreenReader(enabled); });
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    return () => {
      mounted = false;
      subscription.remove();
      if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    };
  }, []);
  const report = useCallback((workspace: Workspace, { nativeEvent }: ScrollEvent) => {
    if (current !== workspace || drawer || screenReader || covered) return;
    if (motion.current.workspace !== workspace) motion.current = { workspace, state: visibleHeader, maximum: 0 };
    const before = motion.current.state;
    const maximum = nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height;
    const offset = nativeEvent.contentOffset.y;
    const boundsChanged = Math.abs(motion.current.maximum - maximum) > 1;
    const after = boundsChanged && maximum >= 32 && offset > 8
      ? { offset: Math.min(offset, maximum), distance: 0, hidden: before.hidden }
      : trackHeader(before, offset, maximum);
    motion.current.state = after;
    motion.current.maximum = maximum;
    if (before.hidden !== after.hidden) setCollapsed({ workspace, value: after.hidden });
  }, [current, drawer, screenReader, covered]);
  useEffect(() => {
    if (covered || !returnToAdd.current) return;
    returnToAdd.current = false;
    if (screenReader) focus(addButton);
  }, [covered, focus, screenReader]);
  function closeDrawer() {
    setDrawer(false);
    if (screenReader) focus(menu);
  }
  function navigate(workspace: Workspace) {
    motion.current = { workspace, state: visibleHeader, maximum: 0 };
    setCollapsed(undefined);
    go(workspace);
  }
  const headerVisible = drawer || screenReader || collapsed?.workspace !== current || !collapsed.value;

  return <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.background }}>
    <View style={{ flex: 1 }} accessibilityElementsHidden={drawer} importantForAccessibility={drawer ? "no-hide-descendants" : "auto"}>
      {headerVisible && <View style={[styles.header, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Pressable ref={menu} accessibilityRole="button" accessibilityLabel="Open workspace menu" onPress={() => setDrawer(true)} style={styles.menu}>
          <NavIcon type="menu" color={palette.foreground} />
        </Pressable>
        <Copy accessibilityRole="header" variant="title" style={{ flex: 1 }}>{current}</Copy>
      </View>}
      {preview && <PreviewLabel />}
      <View style={{ flex: 1 }}><Scroll.Provider value={report}>{children}</Scroll.Provider></View>
      <View style={{ paddingBottom: Math.max(insets.bottom, 4), backgroundColor: palette.background }}>
        <View pointerEvents="none" style={[styles.railSurface, { backgroundColor: palette.surface }]} />
        <View pointerEvents="none" style={[styles.rail, { borderColor: palette.border }]} />
        <View pointerEvents="none" style={[styles.notch, { backgroundColor: palette.background, borderColor: palette.border }]} />
        <View style={styles.navigation}>
          {(["Dashboard", "add", "Insights"] as const).map((destination) => {
            if (destination === "add") {
              return <Pressable key={destination} ref={addButton} onPress={() => {
                returnToAdd.current = true;
                motion.current = { workspace: current, state: visibleHeader, maximum: 0 };
                setCollapsed(undefined);
                add();
              }} accessibilityRole="button" accessibilityLabel="Add transaction" style={styles.addTarget}>
                <View style={[styles.add, { backgroundColor: palette.primary, boxShadow: palette.shadow }]}>
                  <NavIcon type="add" color={palette.primaryForeground} />
                </View>
                <Copy variant="small" tone="primary">Add</Copy>
              </Pressable>;
            }
            const selected = current === destination;
            const color = selected ? palette.primary : palette.mutedForeground;
            return <Pressable key={destination} onPress={() => navigate(destination)} accessibilityRole="tab"
              accessibilityState={{ selected }} style={styles.destination}>
              <View style={[styles.navIcon, selected && { backgroundColor: palette.accent }]}><NavIcon type={destination} color={color} /></View>
              <Copy variant="small" tone={selected ? "primary" : "mutedForeground"} style={{ textAlign: "center" }}>{destination}</Copy>
            </Pressable>;
          })}
        </View>
      </View>
    </View>
    <Modal visible={drawer} transparent animationType="none" onRequestClose={closeDrawer} onShow={() => { if (screenReader) focus(closeButton); }}>
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: palette.scrim }}>
        <SafeAreaView accessibilityViewIsModal edges={["top", "bottom", "left"]} style={{ width: Math.min(width * 0.85, 360), backgroundColor: palette.surface }}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={[styles.avatar, { backgroundColor: palette.accent }]}><Copy variant="label" tone="primary">{preview ? "AL" : "●"}</Copy></View>
              <Copy accessibilityRole="header" variant="heading" style={{ flex: 1 }}>{preview ? "Alex Lane" : "CashContour account"}</Copy>
            </View>
            <Action label="Close menu" onPress={closeDrawer} controlRef={(view) => { closeButton.current = view; }} />
            {drawerRoutes.map((item) => <Action key={item} label={item} selected={item === current}
              onPress={() => { navigate(item); closeDrawer(); }} />)}
          </ScrollView>
        </SafeAreaView>
        <Pressable style={{ flex: 1 }} onPress={closeDrawer} accessible={false} importantForAccessibility="no" />
      </View>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  menu: { minWidth: 48, minHeight: 52, alignItems: "center", justifyContent: "center" },
  railSurface: { position: "absolute", top: 23, left: 0, right: 0, bottom: 0 },
  rail: { position: "absolute", top: 23, left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  notch: { position: "absolute", top: 22, alignSelf: "center", width: 88, height: 27,
    borderBottomLeftRadius: 42, borderBottomRightRadius: 42, borderColor: "transparent", borderWidth: StyleSheet.hairlineWidth, borderTopWidth: 0 },
  navigation: { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 5, gap: 6 },
  destination: { flex: 1, minHeight: 57, alignItems: "center", justifyContent: "center", paddingVertical: 4, gap: 1 },
  navIcon: { width: 43, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  addTarget: { width: 74, minHeight: 79, alignItems: "center", justifyContent: "flex-end", paddingBottom: 3, gap: 2 },
  add: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
});
