import { createContext, use, useEffect, useRef, useState, type ComponentRef, type PropsWithChildren, type ReactNode, type Ref } from "react";
import {
  AccessibilityInfo, ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet,
  Text, TextInput, View, useWindowDimensions, type ScrollViewProps, type TextInputProps, type TextProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAppearance } from "@/theme/appearance";
import { tokens, type Palette } from "@/theme/colors";
import { intactAmountWidth, isNumericDisplay, stackFinancialRow } from "./amount-layout";
import { segmentsStack, selectorPairGap, selectorPairWidths } from "./control-layout";
import { NativeIcon, type IconName } from "./native-icon";

type NativeView = ComponentRef<typeof View>;
const FocusScope = createContext<{
  remember: (view: NativeView | null) => void; previous: () => NativeView | null;
} | null>(null);
const CardPadding = createContext(0);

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
  const numeric = variant === "money" || variant === "summary" || variant === "hero";
  const bold = variant === "title" || variant === "heading" || variant === "label";
  return <Text {...props} style={[{ color: palette[tone], fontSize: size, fontFamily: fontsLoaded ?
    numeric ? "JetBrainsMono_500Medium" : bold ? "Inter_600SemiBold" : "Inter_400Regular" : undefined,
    fontWeight: !fontsLoaded && bold ? "600" : undefined, fontVariant: numeric ? ["tabular-nums"] : undefined }, style]} />;
}

export function Card({ title, children, inset, trailing, compact }: PropsWithChildren<{
  title?: string; inset?: boolean | "tinted"; trailing?: ReactNode; compact?: boolean;
}>) {
  const { palette } = useAppearance();
  const padding = inset || compact ? 12 : 16;
  return <View style={[styles.card, {
    borderColor: palette.border, borderWidth: inset ? 0 : StyleSheet.hairlineWidth,
    backgroundColor: inset === "tinted" ? palette.accent : inset ? palette.muted : palette.card,
    borderRadius: inset ? tokens.radius.inset : tokens.radius.card, padding,
    gap: compact ? 5 : 9,
  }]}>
    {title && (trailing ? <View style={styles.cardHeader}>
      <Copy variant="heading" accessibilityRole="header" style={{ flexGrow: 1 }}>{title}</Copy>{trailing}
    </View> : <Copy variant="heading" accessibilityRole="header">{title}</Copy>)}
    <CardPadding.Provider value={padding}>{children}</CardPadding.Provider>
  </View>;
}

export function Action({ label, onPress, kind = "secondary", disabled, selected, controlRef, accessibilityLabel, icon, fieldLabel }: {
  label: string; onPress: () => void; kind?: "primary" | "secondary" | "danger" | "text" | "icon" | "selector" | "sheetRow"; disabled?: boolean;
  selected?: boolean; controlRef?: (view: NativeView | null) => void; accessibilityLabel?: string;
  icon?: IconName; fieldLabel?: string;
}) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const target = useRef<NativeView>(null);
  const { fontScale, width } = useWindowDimensions();
  const row = kind === "selector" || kind === "sheetRow";
  const stacked = !!fieldLabel && (fontScale > 1.25 || width < 360);
  const understated = kind === "text" || kind === "icon" || row;
  const tone = kind === "primary" ? "primaryForeground" : kind === "danger" ? "destructive" :
    selected || kind === "text" ? "primary" : "foreground";
  return <Pressable ref={(view) => {
    target.current = view;
    controlRef?.(view);
  }} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? (fieldLabel ? [fieldLabel, label].join(", ") : label)} accessibilityState={{ disabled, selected }} disabled={disabled}
    onPress={() => { focus?.remember(target.current); onPress(); }} style={({ pressed }) => [styles.action, {
      borderColor: selected ? palette.primary : palette.border,
      borderWidth: understated ? 0 : StyleSheet.hairlineWidth, opacity: disabled ? 0.46 : pressed ? 0.72 : 1,
      backgroundColor: kind === "primary" ? palette.primary : selected ? palette.accent : undefined,
      alignSelf: kind === "text" || kind === "icon" ? "flex-start" : undefined,
    }, row && styles.selector, stacked && { flexWrap: "wrap" }]}>
    {icon && <NativeIcon name={icon} color={palette[tone]} size={kind === "icon" ? 22 : 17} />}
    {fieldLabel && <Copy variant="small" tone="mutedForeground" style={stacked ? { width: "100%" } : { flex: 1 }}>{fieldLabel}</Copy>}
    {kind !== "icon" && <Copy variant="label" tone={tone}
      style={{ textAlign: row ? "left" : "center", flex: row ? 1 : undefined, flexShrink: 1, minWidth: 0 }}>{label}</Copy>}
    {kind === "selector" && <View style={styles.selectorChevron}>
      <NativeIcon name="down" color={palette.mutedForeground} size={16} />
    </View>}
  </Pressable>;
}

type Selector = Pick<Parameters<typeof Action>[0], "label" | "onPress" | "disabled">;

function useControlLabelWidths(labels: readonly string[]) {
  const { fontsLoaded } = useAppearance();
  const { fontScale } = useWindowDimensions();
  const [widths, setWidths] = useState<Record<string, number>>({});
  const keyOf = (label: string) => `${fontScale}/${fontsLoaded}/${label}`;
  const probe = <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={styles.labelProbe}>
    <View style={styles.labelProbeContent}>{[...new Set(labels)].map((label) => {
      const key = keyOf(label);
      return widths[key] === undefined && <Copy key={key} variant="label" numberOfLines={1}
        onTextLayout={({ nativeEvent }) => {
          const width = nativeEvent.lines[0]?.width;
          if (width) setWidths((previous) => previous[key] === width ? previous : { ...previous, [key]: width });
        }}>{label}</Copy>;
    })}</View>
  </View>;
  return {
    probe,
    widthOf: (label: string) => widths[keyOf(label)] ?? [...label].reduce((width, character) =>
      width + (/^[\x00-\x7f]$/.test(character) && !/[MW@%]/.test(character) ? 7.4 : 14) * fontScale, 0),
  };
}

export function SelectorPair({ first, second, surface }: { first: Selector; second: Selector; surface?: boolean }) {
  const { palette } = useAppearance();
  const { fontScale, width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const labels = useControlLabelWidths([first.label, second.label]);
  const widths = selectorPairWidths([labels.widthOf(first.label), labels.widthOf(second.label)], width || screen - 64, fontScale);
  return <View style={{ flexDirection: widths ? "row" : "column", gap: selectorPairGap }}
    onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
    {[first, second].map((selector, index) => <View key={index}
      style={[widths && { flexBasis: widths[index], flexGrow: 1, minWidth: 0 },
        surface && { backgroundColor: palette.surface, borderRadius: tokens.radius.control }]}>
      <Action kind="selector" {...selector} />
    </View>)}
    {labels.probe}
  </View>;
}

export function Segments<T extends string>({ options, value, choose, label, icons }: {
  options: readonly T[]; value: T; choose: (value: T) => void; label: string; icons?: Partial<Record<T, IconName>>;
}) {
  const { palette } = useAppearance();
  const { width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const words = options.flatMap((item) => item.split(/\s+/));
  const labels = useControlLabelWidths(words);
  const stacked = segmentsStack(words.map(labels.widthOf), options.length, width || screen - 64, !!icons);
  return <View accessibilityLabel={label} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    style={[styles.segments, { backgroundColor: palette.segmentTrack }, stacked && { flexDirection: "column" }]}>
    {options.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityLabel={item}
      accessibilityState={{ selected: value === item }} onPress={() => { if (item !== value) choose(item); }}
      style={({ pressed }) => [styles.segment, !stacked && { flex: 1 }, value === item && { backgroundColor: palette.segmentSelected }, pressed && { opacity: 0.72 }]}>
      {icons?.[item] && <NativeIcon name={icons[item]} color={value === item ? palette.primary : palette.mutedForeground} size={16} />}
      <Copy variant="label" tone={value === item ? "primary" : "mutedForeground"} style={{ textAlign: "center", flexShrink: 1 }}>{item}</Copy>
    </Pressable>)}
    {labels.probe}
  </View>;
}

export function Field({ label, error, amount, currency, inputRef, style, multiline, ...input }: TextInputProps & {
  label: string; error?: string; amount?: boolean; currency?: string; inputRef?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const { palette, fontsLoaded } = useAppearance();
  const { fontScale } = useWindowDimensions();
  const symbol = currency && new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
    .formatToParts(0).find((part) => part.type === "currency")?.value;
  const editable = <TextInput {...input} multiline={multiline} ref={inputRef} accessibilityLabel={label} placeholderTextColor={palette.mutedForeground}
    selectionColor={palette.primary} style={[styles.input, {
      borderColor: error ? palette.destructive : palette.border, color: palette.foreground,
      fontFamily: fontsLoaded ? amount ? "JetBrainsMono_500Medium" : "Inter_400Regular" : undefined,
      minHeight: multiline ? 74 : 48, textAlignVertical: multiline ? "top" : "center",
    }, amount && { textAlign: "center", fontSize: tokens.type.hero, borderBottomWidth: 0, paddingHorizontal: 2,
      width: intactAmountWidth(input.value || input.placeholder || "0.00", tokens.type.hero, fontScale) + 12, flexShrink: 1 }, style]} />;
  return <View style={{ gap: 6 }}>
    <Copy variant="label" style={amount && { textAlign: "center" }}>{label}</Copy>
    {amount ? <View style={styles.amountInput}>
      {symbol && <Copy variant="summary" accessible={false} tone="mutedForeground">{symbol}</Copy>}
      {editable}
    </View> : editable}
    {error && <Copy tone="destructive" accessibilityLiveRegion="polite">{error}</Copy>}
  </View>;
}

export function Amount({ value, size = "money", tone }: {
  value: string; size?: "money" | "summary" | "hero"; tone?: "success" | "destructive" | "warning" | "primary" | "foreground";
}) {
  const { fontScale, width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  if (!isNumericDisplay(value)) return <Copy variant="label" tone={tone ?? "mutedForeground"}>{value}</Copy>;
  const intrinsic = intactAmountWidth(value, tokens.type[size], fontScale);
  const overflow = intrinsic > (width || screen - 64);
  const content = <Copy selectable variant={size} numberOfLines={1} tone={tone ?? (/^[−-]/.test(value) ? "destructive" : "foreground")}>{value}</Copy>;
  return <View style={{ maxWidth: "100%", minWidth: 0 }} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
    {overflow ? <ScrollView horizontal accessibilityLabel={value} accessibilityHint="Swipe horizontally to see the full amount"
      showsHorizontalScrollIndicator persistentScrollbar nestedScrollEnabled>{content}</ScrollView> : content}
  </View>;
}

export function Metric({ label, value, hero, tone, size }: {
  label: string; value: string; hero?: boolean; size?: "money" | "summary" | "hero"; tone?: "success" | "destructive" | "primary" | "foreground";
}) {
  return <View style={{ gap: 4, flexShrink: 1 }}>
    <Copy variant="small" tone="mutedForeground">{label}</Copy>
    <Amount value={value} size={size ?? (hero ? "hero" : "money")} tone={tone} />
  </View>;
}

export function MoneyRow({ title, subtitle, amount, tone, onPress, icon, status, statusTone, accessibilityHint, selected }: {
  title: string; subtitle?: string; amount?: string; tone?: "success" | "destructive" | "warning" | "foreground"; onPress?: () => void;
  icon?: IconName; status?: string; statusTone?: "success" | "warning" | "destructive" | "mutedForeground"; accessibilityHint?: string; selected?: boolean;
}) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const cardPadding = use(CardPadding);
  const target = useRef<NativeView>(null);
  const { fontScale, width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const rowWidth = width || screen - 64;
  const available = rowWidth - (icon ? 28 : 0) - (onPress ? 19 : 0);
  const stacked = !!amount && stackFinancialRow(amount, title, available, fontScale);
  const amountWidth = amount && isNumericDisplay(amount) ? intactAmountWidth(amount, tokens.type.money, fontScale) : undefined;
  const useCardPadding = stacked && amountWidth && amountWidth > rowWidth;
  const content = <>
    <View style={styles.rowLine}>
      {icon && <NativeIcon name={icon} color={palette[tone ?? "mutedForeground"]} size={18} />}
      <View style={styles.rowBody}>
        <View style={{ flexShrink: 1, gap: 3 }}>
          <Copy variant="label">{title}</Copy>
          {subtitle && <Copy variant="small" tone="mutedForeground">{subtitle}</Copy>}
          {status && <StatusLine text={status} tone={statusTone} />}
        </View>
        {amount && !stacked && <View style={{ minWidth: amountWidth, flexShrink: 0 }}>
          <Amount value={amount} tone={tone} />
        </View>}
      </View>
      {onPress && <NativeIcon name={selected ? "check" : "chevron"} color={selected ? palette.primary : palette.mutedForeground} size={15} />}
    </View>
    {amount && stacked && <View style={useCardPadding ? { marginHorizontal: -Math.max(0, cardPadding - 3) } : undefined}>
      <Amount value={amount} tone={tone} />
    </View>}
  </>;
  const props = { style: [styles.row, { borderTopColor: palette.border }, selected && { backgroundColor: palette.accent }],
    onLayout: ({ nativeEvent }: Parameters<NonNullable<React.ComponentProps<typeof View>["onLayout"]>>[0]) => setWidth(nativeEvent.layout.width) };
  return onPress ? <Pressable {...props} ref={target} onPress={() => { focus?.remember(target.current); onPress(); }} accessibilityRole="button"
    accessibilityState={{ selected }} accessibilityLabel={[title, subtitle, status, amount].filter(Boolean).join(", ")}
    accessibilityHint={accessibilityHint}>{content}</Pressable> : <View {...props}>{content}</View>;
}

export function StatusLine({ text, tone = "mutedForeground" }: { text: string; tone?: "success" | "warning" | "destructive" | "mutedForeground" }) {
  const { palette } = useAppearance();
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
    <NativeIcon name={tone === "success" ? "check" : tone === "mutedForeground" ? "planned" : "attention"} color={palette[tone]} size={14} />
    <Copy variant="small" tone={tone} style={{ flexShrink: 1 }}>{text}</Copy>
  </View>;
}

export function Feedback({ text, busy, retry }: { text: string; busy?: boolean; retry?: () => void }) {
  const { palette } = useAppearance();
  return <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
    {busy && <ActivityIndicator color={palette.primary} />}
    <Copy tone="mutedForeground">{text}</Copy>
    {retry && <Action label="Try again" onPress={retry} />}
  </View>;
}

export function Content({ contentContainerStyle, nativeHeaderInset = 0, ...props }: ScrollViewProps & {
  nativeHeaderInset?: number; ref?: Ref<ComponentRef<typeof ScrollView>>;
}) {
  return <ScrollView {...props} keyboardShouldPersistTaps="handled"
    contentContainerStyle={[styles.content, nativeHeaderInset > 0 && { paddingTop: nativeHeaderInset + tokens.space.gutter }, contentContainerStyle]} />;
}

export function DetailFrame({ title, close, footer, children, closeLabel = "Back", preview }: PropsWithChildren<{
  title: string; close: () => void; footer?: ReactNode; closeLabel?: string; preview?: boolean;
}>) {
  const { palette } = useAppearance();
  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.detailHeader, { borderBottomColor: palette.border, backgroundColor: palette.surface }]}>
        <Action label={closeLabel} onPress={close} icon={closeLabel === "Close" ? "close" : "back"} kind="icon" />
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
export function SelectionSheet({ title, children, close }: PropsWithChildren<{ title: string; close: () => void }>) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const [opener] = useState(() => focus?.previous() ?? null);
  const closeButton = useRef<NativeView>(null);
  useEffect(() => () => focusControl(opener), [opener]);
  return <Modal transparent animationType="none" onRequestClose={close} onShow={() => focusControl(closeButton.current)}>
    <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end", backgroundColor: palette.scrim }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} importantForAccessibility="no" />
      <SafeAreaView edges={["bottom", "left", "right"]} accessibilityViewIsModal style={{
        maxHeight: "85%", borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: palette.surface,
      }}>
        <View style={[styles.detailHeader, { borderBottomColor: palette.border }]}>
          <View style={{ flex: 1 }}><Copy accessibilityRole="header" variant="heading">{title}</Copy></View>
          <Action label="Close" kind="icon" icon="close" onPress={close} controlRef={(view) => { closeButton.current = view; }} />
        </View>
        {children}
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}

export function Picker({ title, options, selected, choose, close, ordered, searchable = true }: {
  title: string; options: readonly Choice[]; selected?: string; choose: (id: string) => void; close: () => void; ordered?: boolean; searchable?: boolean;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase();
  const visible = options.filter((item) => [item.label, item.detail].some((value) => value?.toLocaleLowerCase().includes(search)));
  if (!ordered) visible.sort((a, b) => Number(Boolean(a.id)) - Number(Boolean(b.id)) || a.label.localeCompare(b.label));
  return <SelectionSheet title={title} close={close}>
        <FlatList keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 4, gap: 3 }]}
          data={visible} keyExtractor={(item) => item.id}
          ListHeaderComponent={searchable ? <Field label="Search" value={query} onChangeText={setQuery} /> : undefined}
          ListEmptyComponent={<Feedback text="No matching options." />}
          renderItem={({ item }) => <Action label={item.detail ? `${item.label} · ${item.detail}` : item.label}
            accessibilityLabel={item.label + (item.detail ? ", " + item.detail : "")} kind="sheetRow"
            selected={item.id === selected} icon={item.id === selected ? "check" : undefined}
            onPress={() => { Keyboard.dismiss(); choose(item.id); close(); }} />}
        />
  </SelectionSheet>;
}

export function usePicker() {
  const [picker, setPicker] = useState<Omit<Parameters<typeof Picker>[0], "close"> | null>(null);
  return {
    open: (props: Omit<Parameters<typeof Picker>[0], "close">) => {
      Keyboard.dismiss();
      setPicker(props);
    },
    sheet: picker && <Picker {...picker} close={() => setPicker(null)} />,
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

export function MonthStepper({ label, previous, next, open }: { label: string; previous?: () => void; next?: () => void; open: () => void }) {
  const { palette } = useAppearance();
  return <View style={[styles.month, { backgroundColor: palette.surface, borderColor: palette.border }]}>
    <Action label="Previous month" icon="back" kind="icon" disabled={!previous} onPress={previous ?? (() => {})} />
    <View style={{ flex: 1 }}><Action label={label} kind="selector" onPress={open} /></View>
    <Action label="Next month" icon="chevron" kind="icon" disabled={!next} onPress={next ?? (() => {})} />
  </View>;
}

export function Columns({ children }: PropsWithChildren) {
  const { fontScale, width } = useWindowDimensions();
  return <View style={{ flexDirection: fontScale > 1.25 || width < 360 ? "column" : "row", gap: 8 }}>{children}</View>;
}

export const styles = StyleSheet.create({
  content: { padding: tokens.space.gutter, paddingBottom: 24, gap: tokens.space.related },
  segments: { flexDirection: "row", gap: 3, borderRadius: 10, paddingHorizontal: 3, paddingVertical: 2 },
  segment: { minHeight: 48, paddingHorizontal: 6, paddingVertical: 5, flexDirection: "row", gap: 5,
    alignItems: "center", justifyContent: "center", borderRadius: 8 },
  card: { gap: 9 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 4 },
  action: { borderWidth: StyleSheet.hairlineWidth, borderRadius: tokens.radius.control, minHeight: 48, minWidth: 48,
    paddingHorizontal: 10, paddingVertical: 6, gap: 7, flexDirection: "row", justifyContent: "center", alignItems: "center" },
  selector: { justifyContent: "flex-start", paddingHorizontal: 6, columnGap: 6 },
  selectorChevron: { width: 16, flexShrink: 0, alignSelf: "center" },
  labelProbe: { position: "absolute", width: 0, height: 0, opacity: 0, overflow: "hidden" },
  labelProbeContent: { position: "absolute", top: 0, left: 0, width: 4096 },
  month: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  row: { borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48, justifyContent: "center", gap: 4, paddingVertical: 7 },
  rowLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 7 },
  rowBody: { flex: 1, minWidth: 0, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 7 },
  input: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 3, paddingVertical: 8, fontSize: 16 },
  amountInput: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5 },
  detailHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 4, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  detailFooter: { paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
