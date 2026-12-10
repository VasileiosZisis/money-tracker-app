import { createContext, use, useRef, useState, type ComponentRef, type PropsWithChildren, type ReactNode, type Ref } from "react";
import {
  AccessibilityInfo, ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet,
  Text, TextInput, View, useWindowDimensions, type ScrollViewProps, type TextInputProps, type TextProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAppearance } from "@/theme/appearance";
import { tokens, type Palette } from "@/theme/colors";

type NativeView = ComponentRef<typeof View>;
const FocusScope = createContext<{
  remember: (view: NativeView | null) => void; previous: () => NativeView | null;
} | null>(null);

export function ControlFocusProvider({ children }: PropsWithChildren) {
  const previous = useRef<NativeView>(null);
  return <FocusScope.Provider value={{ remember: (view) => { previous.current = view; }, previous: () => previous.current }}>
    {children}
  </FocusScope.Provider>;
}

function focusControl(view: NativeView | null) {
  if (view) void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
    if (enabled) setTimeout(() => AccessibilityInfo.sendAccessibilityEvent(view, "focus"), 100);
  });
}

export function Copy({ variant = "body", tone = "foreground", style, ...props }: TextProps & {
  variant?: keyof typeof tokens.type;
  tone?: "foreground" | "mutedForeground" | "primary" | "primaryForeground" | "warning" | "success" | "destructive";
}) {
  const { palette, fontsLoaded } = useAppearance();
  const size = tokens.type[variant];
  const numeric = variant === "money" || variant === "hero";
  const bold = variant === "title" || variant === "heading" || variant === "label";
  return <Text {...props} style={[{ color: palette[tone], fontSize: size, fontFamily: fontsLoaded ?
    numeric ? "JetBrainsMono_500Medium" : bold ? "Inter_600SemiBold" : "Inter_400Regular" : undefined,
    fontWeight: !fontsLoaded && bold ? "600" : undefined, fontVariant: numeric ? ["tabular-nums"] : undefined }, style]} />;
}

export function Card({ title, children, inset }: PropsWithChildren<{ title?: string; inset?: boolean }>) {
  const { palette } = useAppearance();
  return <View style={[styles.card, {
    borderColor: palette.border, backgroundColor: inset ? palette.muted : palette.card, borderRadius: inset ? tokens.radius.inset : tokens.radius.card,
  }]}>
    {title && <Copy variant="heading" accessibilityRole="header">{title}</Copy>}
    {children}
  </View>;
}

export function Action({ label, onPress, kind = "secondary", disabled, selected, controlRef, accessibilityLabel }: {
  label: string; onPress: () => void; kind?: "primary" | "secondary" | "danger"; disabled?: boolean;
  selected?: boolean; controlRef?: (view: NativeView | null) => void; accessibilityLabel?: string;
}) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const target = useRef<NativeView>(null);
  return <Pressable ref={(view) => {
    target.current = view;
    controlRef?.(view);
  }} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled, selected }} disabled={disabled}
    onPress={() => { focus?.remember(target.current); onPress(); }} style={({ pressed }) => [styles.action, {
      borderColor: selected ? palette.primary : palette.border, opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
      backgroundColor: kind === "primary" ? palette.primary : selected ? palette.accent : palette.surface,
    }]}>
    <Copy variant="label" tone={kind === "primary" ? "primaryForeground" : kind === "danger" ? "destructive" : selected ? "primary" : "foreground"}
      style={{ textAlign: "center" }}>{label}</Copy>
  </Pressable>;
}

export function Segments<T extends string>({ options, value, choose, label }: {
  options: readonly T[]; value: T; choose: (value: T) => void; label: string;
}) {
  const { fontScale } = useWindowDimensions();
  const basis = fontScale > 1.25 ? "100%" : "24%";
  return <View accessibilityLabel={label} style={styles.segments}>
    {options.map((item) => <View key={item} style={{ flexGrow: 1, flexBasis: basis }}>
      <Action label={item} selected={value === item} onPress={() => choose(item)} />
    </View>)}
  </View>;
}

export function Field({ label, error, amount, inputRef, style, multiline, ...input }: TextInputProps & {
  label: string; error?: string; amount?: boolean; inputRef?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const { palette, fontsLoaded } = useAppearance();
  return <View style={{ gap: 6 }}>
    <Copy variant="label" style={amount && { textAlign: "center" }}>{label}</Copy>
    <TextInput {...input} multiline={multiline} ref={inputRef} accessibilityLabel={label} placeholderTextColor={palette.mutedForeground}
      selectionColor={palette.primary} style={[styles.input, {
        borderColor: error ? palette.destructive : palette.border, backgroundColor: palette.surface, color: palette.foreground,
        fontFamily: fontsLoaded ? amount ? "JetBrainsMono_500Medium" : "Inter_400Regular" : undefined,
        minHeight: multiline ? 80 : 48, textAlignVertical: multiline ? "top" : "center",
      }, amount && { textAlign: "center", fontSize: tokens.type.hero }, style]} />
    {error && <Copy tone="destructive" accessibilityLiveRegion="polite">{error}</Copy>}
  </View>;
}

export function Metric({ label, value, hero, tone }: {
  label: string; value: string; hero?: boolean; tone?: "success" | "destructive" | "primary" | "foreground";
}) {
  return <View style={{ gap: 4, flexShrink: 1 }}>
    <Copy variant="small" tone="mutedForeground">{label}</Copy>
    <Copy selectable variant={hero ? "hero" : "money"} tone={tone ?? (value.startsWith("−") || value.startsWith("-") ? "destructive" : "foreground")}>{value}</Copy>
  </View>;
}

export function MoneyRow({ title, subtitle, amount, tone, onPress }: {
  title: string; subtitle?: string; amount?: string; tone?: "success" | "destructive" | "warning" | "foreground"; onPress?: () => void;
}) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const target = useRef<NativeView>(null);
  const { fontScale } = useWindowDimensions();
  const content = <>
    <View style={{ flexShrink: 1, gap: 3 }}>
      <Copy variant="label">{title}</Copy>
      {subtitle && <Copy variant="small" tone="mutedForeground">{subtitle}</Copy>}
    </View>
    {amount && <Copy variant="money" tone={tone} style={{ flexShrink: 1 }}>{amount}</Copy>}
  </>;
  const style = [
    styles.row, { borderTopColor: palette.border },
    fontScale > 1.25 && { flexDirection: "column" as const, alignItems: "flex-start" as const, gap: 6 },
  ];
  return onPress ? <Pressable ref={target} style={style} onPress={() => { focus?.remember(target.current); onPress(); }} accessibilityRole="button"
    accessibilityLabel={[title, subtitle, amount].filter(Boolean).join(", ")}>{content}</Pressable> : <View style={style}>{content}</View>;
}

export function Feedback({ text, busy, retry }: { text: string; busy?: boolean; retry?: () => void }) {
  const { palette } = useAppearance();
  return <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
    {busy && <ActivityIndicator color={palette.primary} />}
    <Copy tone="mutedForeground">{text}</Copy>
    {retry && <Action label="Try again" onPress={retry} />}
  </View>;
}

export function Content({ contentContainerStyle, ...props }: ScrollViewProps) {
  return <ScrollView {...props} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, contentContainerStyle]} />;
}

export function DetailFrame({ title, close, footer, children, closeLabel = "Back", preview }: PropsWithChildren<{
  title: string; close: () => void; footer?: ReactNode; closeLabel?: string; preview?: boolean;
}>) {
  const { palette } = useAppearance();
  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.detailHeader, { borderBottomColor: palette.border, backgroundColor: palette.surface }]}>
        <Action label={closeLabel} onPress={close} />
        <View style={{ flex: 1 }}><Copy variant="title" accessibilityRole="header">{title}</Copy></View>
      </View>
      {preview && <PreviewLabel />}
      <Content keyboardDismissMode="on-drag">{children}</Content>
      {footer && <View style={[styles.detailFooter, { borderTopColor: palette.border, backgroundColor: palette.surface }]}>{footer}</View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function PreviewLabel() {
  const { palette } = useAppearance();
  return <View style={{ backgroundColor: palette.accent, paddingVertical: 5, paddingHorizontal: 16 }}>
    <Copy variant="small" style={{ textAlign: "center" }}>Design preview — fictional data</Copy>
  </View>;
}

export type Choice = { id: string; label: string; detail?: string };
export function Picker({ title, options, selected, choose, close, ordered }: {
  title: string; options: readonly Choice[]; selected?: string; choose: (id: string) => void; close: () => void; ordered?: boolean;
}) {
  const { palette } = useAppearance();
  const closeButton = useRef<NativeView>(null);
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase();
  const visible = options.filter((item) => [item.label, item.detail].some((value) => value?.toLocaleLowerCase().includes(search)));
  if (!ordered) visible.sort((a, b) => Number(Boolean(a.id)) - Number(Boolean(b.id)) || a.label.localeCompare(b.label));
  return <Modal transparent animationType="none" onRequestClose={close} onShow={() => focusControl(closeButton.current)}>
    <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end", backgroundColor: palette.scrim }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} importantForAccessibility="no" />
      <SafeAreaView edges={["bottom", "left", "right"]} accessibilityViewIsModal style={{
        maxHeight: "85%", borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: palette.surface,
      }}>
        <View style={styles.detailHeader}>
          <View style={{ flex: 1 }}><Copy accessibilityRole="header" variant="heading">{title}</Copy></View>
          <Action label="Close" onPress={close} controlRef={(view) => { closeButton.current = view; }} />
        </View>
        <Content contentContainerStyle={{ paddingTop: 4 }}>
          <Field label="Search" value={query} onChangeText={setQuery} />
          {!visible.length && <Feedback text="No matching options." />}
          {visible.map((item) => <MoneyRow key={item.id} title={item.label}
            subtitle={[item.id === selected ? "Selected" : undefined, item.detail].filter(Boolean).join(" · ")}
            onPress={() => { Keyboard.dismiss(); choose(item.id); close(); }} />)}
        </Content>
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}

export function usePicker() {
  const [picker, setPicker] = useState<Omit<Parameters<typeof Picker>[0], "close"> | null>(null);
  const focus = use(FocusScope);
  const opener = useRef<NativeView>(null);
  return {
    open: (props: Omit<Parameters<typeof Picker>[0], "close">) => {
      opener.current = focus?.previous() ?? null;
      Keyboard.dismiss();
      setPicker(props);
    },
    sheet: picker && <Picker {...picker} close={() => {
      setPicker(null);
      focusControl(opener.current);
    }} />,
  };
}
export function percentWidth(value: number): `${number}%` {
  return `${Math.max(0, Math.min(100, value))}%`;
}
export function Bar({ width, color }: { width: number; color?: Palette["charts"][number] }) {
  const { palette } = useAppearance();
  return <View importantForAccessibility="no-hide-descendants" style={{ backgroundColor: palette.muted, height: 7, borderRadius: 4 }}>
    <View style={{ width: percentWidth(width), backgroundColor: color ?? palette.primary, height: 7, borderRadius: 4 }} />
  </View>;
}

export const styles = StyleSheet.create({
  content: { padding: tokens.space.gutter, paddingBottom: 24, gap: 14 },
  segments: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  card: { padding: 16, borderWidth: StyleSheet.hairlineWidth, gap: 12 },
  action: { borderWidth: StyleSheet.hairlineWidth, borderRadius: tokens.radius.control, minHeight: 48, minWidth: 48,
    paddingHorizontal: 10, paddingVertical: 8, justifyContent: "center", alignItems: "center" },
  row: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    minHeight: 48, gap: 8, paddingVertical: 10 },
  input: { borderWidth: 1, borderRadius: tokens.radius.control, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  detailHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 4, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  detailFooter: { paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
