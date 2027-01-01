import { setStringAsync } from "expo-clipboard";
import { createContext, use, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentRef, type PropsWithChildren, type ReactNode, type Ref, type RefObject } from "react";
import {
  AccessibilityInfo, ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet,
  Text, TextInput, View, useWindowDimensions, type LayoutChangeEvent, type ScrollViewProps, type TextInputProps, type TextProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useDestinationSuccessNotice } from "@/finance/success-notice-provider";
import { useAppearance } from "@/theme/appearance";
import { tokens, type Palette } from "@/theme/colors";
import { amountWithInspectionBreaks, intactAmountWidth, isNumericDisplay, needsAmountInspection, stackFinancialRow } from "./amount-layout";
import { segmentsStack, selectorPairGap, selectorPairWidths } from "./control-layout";
import { FormFieldFocus, FormScrollView } from "./form-scroll";
import { NativeIcon, type IconName } from "./native-icon";
import { matchingPickerChoices, type Choice } from "./picker-options";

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

function focusControl(target: () => NativeView | null) {
  void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
    if (enabled) setTimeout(() => {
      const view = target();
      if (view) AccessibilityInfo.sendAccessibilityEvent(view, "focus");
    }, 100);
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

export function SuccessBanner({ inset = false, workspace }: { inset?: boolean; workspace?: string }) {
  const { palette } = useAppearance();
  const notice = useDestinationSuccessNotice(workspace);
  if (!notice) return null;
  return <View style={{ backgroundColor: palette.surface, borderColor: palette.success,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: tokens.radius.control, overflow: "hidden",
    ...(inset && { marginHorizontal: tokens.space.gutter, marginTop: tokens.space.related }) }}>
    <Copy variant="heading" tone="success" accessibilityLiveRegion="polite" testID="financial-success-banner"
      style={{ backgroundColor: palette.accent, paddingVertical: tokens.space.related, paddingHorizontal: tokens.space.gutter }}>
      {notice.message}
    </Copy>
  </View>;
}

export function Card({ title, children, inset, trailing, compact, stackHeader }: PropsWithChildren<{
  title?: string; inset?: boolean | "tinted"; trailing?: ReactNode; compact?: boolean; stackHeader?: boolean;
}>) {
  const { palette } = useAppearance();
  const padding = inset || compact ? 12 : 16;
  return <View style={[styles.card, {
    borderColor: palette.border, borderWidth: inset ? 0 : StyleSheet.hairlineWidth,
    backgroundColor: inset === "tinted" ? palette.accent : inset ? palette.muted : palette.card,
    borderRadius: inset ? tokens.radius.inset : tokens.radius.card, padding,
    gap: compact ? 5 : 9,
  }]}>
    {title && (trailing ? <View style={[styles.cardHeader, stackHeader && { flexDirection: "column", alignItems: "stretch" }]}>
      <Copy variant="heading" accessibilityRole="header" style={stackHeader ? undefined : { flex: 1 }}>{title}</Copy>{trailing}
    </View> : <Copy variant="heading" accessibilityRole="header">{title}</Copy>)}
    <CardPadding.Provider value={padding}>{children}</CardPadding.Provider>
  </View>;
}

export function Action({ label, onPress, kind = "secondary", disabled, selected, controlRef, accessibilityLabel, accessibilityHint, icon, fieldLabel, labelAlign, integrated, compactValue }: {
  label: string; onPress: () => void; kind?: "primary" | "secondary" | "danger" | "text" | "icon" | "selector" | "sheetRow" | "navigation"; disabled?: boolean;
  selected?: boolean; controlRef?: (view: NativeView | null) => void; accessibilityLabel?: string; accessibilityHint?: string;
  icon?: IconName; fieldLabel?: string; labelAlign?: "left" | "center"; integrated?: boolean;
  compactValue?: { status?: string };
}) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const target = useRef<NativeView>(null);
  const { fontScale, width } = useWindowDimensions();
  const selector = kind === "selector";
  const compactSelector = selector && (!fieldLabel || !!compactValue) && !integrated;
  const row = selector || kind === "sheetRow" || kind === "navigation";
  const stacked = !!fieldLabel && (fontScale > 1.25 || width < 360);
  const understated = kind === "text" || kind === "icon" || kind === "sheetRow" || integrated;
  const tone = kind === "primary" ? "primaryForeground" : kind === "danger" ? "destructive" :
    selected || kind === "text" ? "primary" : "foreground";
  const surface = {
    borderColor: selected ? palette.primary : palette.border,
    borderWidth: understated ? 0 : selector ? 1 : StyleSheet.hairlineWidth,
    backgroundColor: kind === "primary" ? palette.primary : selected ? palette.accent : selector && !integrated ? palette.surface : undefined,
  };
  const spokenValue = compactValue?.status ? `${label}, ${compactValue.status}` : label;
  const content = <>
    {icon && <NativeIcon name={icon} color={palette[tone]} size={kind === "icon" ? 22 : 17} />}
    {fieldLabel && !compactValue && <Copy variant="small" tone="mutedForeground" style={stacked ? { width: "100%" } : { flex: 1 }}>{fieldLabel}</Copy>}
    {compactValue ? <View style={styles.selectorValue}>
      <Copy variant="label" tone={tone} numberOfLines={fontScale > 1.25 ? 2 : 1} ellipsizeMode="tail">{label}</Copy>
      {compactValue.status && <Copy variant="small" tone="mutedForeground">{compactValue.status}</Copy>}
    </View> : kind !== "icon" && <Copy variant="label" tone={tone}
      style={[{ textAlign: labelAlign ?? (row ? "left" : "center"), flex: row && !compactSelector ? 1 : undefined, flexShrink: 1, minWidth: 0 },
        compactSelector && styles.compactSelectorLabel]}>{label}</Copy>}
    {(selector || kind === "navigation") && <View style={styles.selectorIndicator}>
      <NativeIcon name={selector ? "select" : "chevron"} color={palette.mutedForeground} size={16} />
    </View>}
  </>;
  const action = <Pressable ref={(view) => {
    target.current = view;
    controlRef?.(view);
  }} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? (fieldLabel ? [fieldLabel, spokenValue].join(", ") : spokenValue)}
    accessibilityHint={accessibilityHint} accessibilityState={{ disabled, selected }} disabled={disabled}
    onPress={() => { focus?.remember(target.current); onPress(); }} style={({ pressed }) => [
      compactSelector ? styles.compactSelectorTarget : [styles.action, surface, row && styles.selector, stacked && { flexWrap: "wrap" }],
      { opacity: disabled ? 0.46 : pressed ? 0.72 : 1, alignSelf: kind === "text" || kind === "icon" ? "flex-start" : undefined },
    ]}>
    {compactSelector ? <View style={[styles.selector, styles.compactSelectorSurface, surface]}>{content}</View> : content}
  </Pressable>;
  return compactValue && fieldLabel ? <View>
    <Copy variant="small" tone="mutedForeground" importantForAccessibility="no" accessible={false}>{fieldLabel}</Copy>
    {action}
  </View> : action;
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

export function SelectorPair({ first, second, labelAlign }: {
  first: Selector; second: Selector; labelAlign?: "left" | "center";
}) {
  const { fontScale, width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const labels = useControlLabelWidths([first.label, second.label]);
  const widths = selectorPairWidths([labels.widthOf(first.label), labels.widthOf(second.label)], width || screen - 64, fontScale);
  return <View style={{ flexDirection: widths ? "row" : "column", gap: selectorPairGap }}
    onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
    {[first, second].map((selector, index) => <View key={index}
      style={widths ? { flexBasis: widths[index], flexGrow: 1, minWidth: 0 } : undefined}>
      <Action kind="selector" labelAlign={labelAlign} {...selector} />
    </View>)}
    {labels.probe}
  </View>;
}

export function Segments<T extends string>({ options, value, choose, label, optionLabel, icons }: {
  options: readonly T[]; value: T; choose: (value: T) => void; label: string; optionLabel?: (item: T) => string;
  icons?: Partial<Record<T, IconName>>;
}) {
  const { palette } = useAppearance();
  const { width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const words = options.flatMap((item) => item.split(/\s+/));
  const labels = useControlLabelWidths(words);
  const stacked = segmentsStack(words.map(labels.widthOf), options.length, width || screen - 64, !!icons);
  return <View accessibilityLabel={label} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    style={[styles.segments, { backgroundColor: palette.segmentTrack }, stacked && { flexDirection: "column" }]}>
    {options.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityLabel={optionLabel?.(item) ?? item}
      accessibilityState={{ selected: value === item }} onPress={() => { if (item !== value) choose(item); }}
      style={({ pressed }) => [styles.segment, !stacked && { flex: 1 }, value === item && { backgroundColor: palette.segmentSelected }, pressed && { opacity: 0.72 }]}>
      {icons?.[item] && <NativeIcon name={icons[item]} color={value === item ? palette.primary : palette.mutedForeground} size={16} />}
      <Copy variant="label" tone={value === item ? "primary" : "mutedForeground"} style={{ textAlign: "center", flexShrink: 1 }}>{item}</Copy>
    </Pressable>)}
    {labels.probe}
  </View>;
}

export function Field({ label, error, errorPosition = "after", amount, currency, inputRef, style, multiline, onFocus, onBlur, ...input }: TextInputProps & {
  label: string; error?: string; amount?: boolean; currency?: string; inputRef?: Ref<ComponentRef<typeof TextInput>>;
  errorPosition?: "before" | "after";
}) {
  const { palette, fontsLoaded } = useAppearance();
  const formFocus = use(FormFieldFocus);
  const group = useRef<NativeView>(null);
  const nativeInput = useRef<ComponentRef<typeof TextInput>>(null);
  useImperativeHandle(inputRef, () => nativeInput.current!, []);
  const [focused, setFocused] = useState(false);
  const [amountWidth, setAmountWidth] = useState(0);
  const [symbolWidth, setSymbolWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const symbol = useMemo(() => currency && new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
    .formatToParts(0).find((part) => part.type === "currency")?.value, [currency]);
  const inputSurface = { backgroundColor: palette.muted, borderColor: error ? palette.destructive : focused ? palette.primary : palette.border };
  const currencySlot = symbol ? (symbolWidth || intactAmountWidth(symbol, tokens.type.summary, fontScale)) + 5 : 0;
  const amountTextWidth = amount ? intactAmountWidth(input.value || input.placeholder || "0.00", tokens.type.hero, fontScale) : 0;
  const symbolLeft = Math.max(4, (amountWidth - currencySlot - amountTextWidth) / 2);

  const editable = <TextInput {...input} multiline={multiline} ref={nativeInput} accessibilityLabel={label} placeholderTextColor={palette.mutedForeground}
    onFocus={(event) => {
      setFocused(true);
      if (group.current && nativeInput.current) formFocus?.focus(group.current, nativeInput.current);
      onFocus?.(event);
    }}
    onBlur={(event) => { setFocused(false); if (group.current) formFocus?.blur(group.current); onBlur?.(event); }}
    selectionColor={palette.primary} underlineColorAndroid="transparent" style={[styles.input, !amount && styles.inputWell, !amount && inputSurface, {
      color: palette.foreground,
      fontFamily: fontsLoaded ? amount ? "JetBrainsMono_500Medium" : "Inter_400Regular" : undefined,
      minHeight: multiline ? 74 : 48, textAlignVertical: multiline ? "top" : "center",
    }, multiline && { maxHeight: 112 }, amount && { textAlign: "center", fontSize: tokens.type.hero,
      paddingLeft: currencySlot + 4, paddingRight: 4 }, style]} />;
  const errorText = error && <Copy tone="destructive" accessibilityLiveRegion="polite">{error}</Copy>;
  return <View ref={group} collapsable={!formFocus} style={{ gap: 6 }}>
    <Copy variant="label" style={amount && { textAlign: "center" }}>{label}</Copy>
    {errorPosition === "before" && errorText}
    {amount ? <View onLayout={({ nativeEvent }) => setAmountWidth(nativeEvent.layout.width)} style={[styles.inputWell, inputSurface]}>
      {editable}
      {symbol && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        onLayout={({ nativeEvent }) => setSymbolWidth(nativeEvent.layout.width)}
        style={[styles.amountCurrency, { left: symbolLeft, opacity: amountWidth ? 1 : 0 }]}>
        <Copy variant="summary" tone="mutedForeground">{symbol}</Copy>
      </View>}
    </View> : editable}
    {errorPosition === "after" && errorText}
  </View>;
}

type AmountSize = "money" | "summary" | "hero";
type AmountTone = "success" | "destructive" | "warning" | "primary" | "foreground";

function useAmountLayout(value: string | undefined, size: AmountSize, monetary: boolean) {
  const { fontsLoaded } = useAppearance();
  const { fontScale, width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [measurement, setMeasurement] = useState<{ key: string; width: number }>();
  const numeric = !!value && isNumericDisplay(value);
  const estimate = numeric ? intactAmountWidth(value, tokens.type[size], fontScale) : 0;
  const key = `${fontScale}/${fontsLoaded}/${size}/${value}`;
  const naturalWidth = measurement?.key === key ? measurement.width : undefined;
  const inspection = monetary && needsAmountInspection(naturalWidth, width);
  const probe = monetary && numeric && naturalWidth === undefined &&
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.labelProbe}>
      <View style={styles.labelProbeContent}>
        <Copy key={key} variant={size} numberOfLines={1} onTextLayout={({ nativeEvent }) => {
          const measuredWidth = nativeEvent.lines[0]?.width;
          if (measuredWidth) setMeasurement({ key, width: measuredWidth });
        }}>{value}</Copy>
      </View>
    </View>;
  return {
    numeric, inspection, probe, naturalWidth, estimate,
    overflow: (naturalWidth ?? estimate) > (width || screen - 64),
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => setWidth(nativeEvent.layout.width),
  };
}

function amountTone(value: string, tone?: AmountTone) {
  return tone ?? (/^[−-]/.test(value) ? "destructive" : "foreground");
}

function AmountLine({ value, size, tone, layout }: {
  value: string; size: AmountSize; tone?: AmountTone; layout: ReturnType<typeof useAmountLayout>;
}) {
  if (!layout.numeric) return <Copy variant="label" tone={tone ?? "mutedForeground"}>{value}</Copy>;
  const content = <Copy selectable variant={size} numberOfLines={1} tone={amountTone(value, tone)}>{value}</Copy>;
  return <View style={{ maxWidth: "100%", minWidth: 0 }} onLayout={layout.onLayout}>
    {layout.probe}
    {layout.overflow ? <ScrollView horizontal accessibilityLabel={value} accessibilityHint="Swipe horizontally to see the full amount"
      showsHorizontalScrollIndicator persistentScrollbar nestedScrollEnabled>{content}</ScrollView> : content}
  </View>;
}

function AmountInspection({ value, label, tone }: { value: string; label?: string; tone?: AmountTone }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<NativeView>(null);
  return <>
    <Action label="View full amount" kind="text" accessibilityLabel={label ? `View full amount, ${label}` : undefined}
      controlRef={(view) => { opener.current = view; }} onPress={() => setOpen(true)} />
    {open && <AmountInspectionSheet value={value} tone={tone} opener={opener} close={() => setOpen(false)} />}
  </>;
}

function AmountInspectionSheet({ value, tone, opener, close }: {
  value: string; tone?: AmountTone; opener: RefObject<NativeView | null>; close: () => void;
}) {
  const exactAmount = useRef<NativeView>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [copying, setCopying] = useState(false);

  function reportCopy(message: string) {
    setCopyStatus(message);
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(message);
  }

  async function copyExactAmount() {
    setCopying(true);
    try {
      const copied = await setStringAsync(value, { android: { isSensitive: true }, ios: { localOnly: true } });
      reportCopy(copied ? "Exact amount copied." : "Could not copy the amount. Try again.");
    } catch {
      reportCopy("Could not copy the amount. Try again.");
    } finally {
      setCopying(false);
    }
  }

  return <SelectionSheet title="Full amount" close={close} initialFocus={exactAmount} restoreFocusTo={opener}>
    <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.content}>
      <View ref={exactAmount} accessible accessibilityLabel={value} onAccessibilityEscape={close} style={styles.inspectedAmount}>
        <Copy variant="money" tone={amountTone(value, tone)} textBreakStrategy="simple" style={{ textAlign: "center" }}>
          {amountWithInspectionBreaks(value)}
        </Copy>
      </View>
      <Action label="Copy exact amount" kind="primary" disabled={copying} onPress={() => { void copyExactAmount(); }} />
      {copyStatus && <Copy variant="small" accessibilityLiveRegion="polite">{copyStatus}</Copy>}
    </ScrollView>
  </SelectionSheet>;
}

export function Amount({ value, size = "money", tone, label, monetary = true }: {
  value: string; size?: AmountSize; tone?: AmountTone; label?: string; monetary?: boolean;
}) {
  const layout = useAmountLayout(value, size, monetary);
  return <>
    <AmountLine value={value} size={size} tone={tone} layout={layout} />
    {layout.inspection && <AmountInspection value={value} label={label} tone={tone} />}
  </>;
}

export function Metric({ label, value, hero, tone, size, monetary }: {
  label: string; value: string; hero?: boolean; size?: AmountSize; tone?: AmountTone; monetary?: boolean;
}) {
  return <View style={{ gap: 4, flexShrink: 1 }}>
    <Copy variant="small" tone="mutedForeground">{label}</Copy>
    <Amount value={value} size={size ?? (hero ? "hero" : "money")} tone={tone} label={label} monetary={monetary} />
  </View>;
}

export function MoneyRow({ title, subtitle, amount, tone, onPress, icon, status, statusTone, accessibilityHint, selected, expanded, monetary = true }: {
  title: string; subtitle?: string; amount?: string; tone?: "success" | "destructive" | "warning" | "foreground"; onPress?: () => void;
  icon?: IconName; status?: string; statusTone?: "success" | "warning" | "destructive" | "mutedForeground";
  accessibilityHint?: string; selected?: boolean; expanded?: boolean; monetary?: boolean;
}) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const cardPadding = use(CardPadding);
  const target = useRef<NativeView>(null);
  const { fontScale, width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const amountLayout = useAmountLayout(amount, "money", monetary);
  const rowWidth = width || screen - 64;
  const trailingWidth = onPress ? (expanded === undefined ? 19 : 29) : 0;
  const available = rowWidth - (icon ? 28 : 0) - trailingWidth;
  const stacked = !!amount && stackFinancialRow(amount, title, available, fontScale);
  const amountWidth = amountLayout.numeric ? amountLayout.estimate : undefined;
  const useCardPadding = stacked && Math.max(amountWidth ?? 0, amountLayout.naturalWidth ?? 0) > rowWidth;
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
          <AmountLine value={amount} size="money" tone={tone} layout={amountLayout} />
        </View>}
      </View>
      {onPress && (expanded === undefined
        ? <NativeIcon name={selected ? "check" : "chevron"} color={selected ? palette.primary : palette.mutedForeground} size={15} />
        : <View style={[styles.disclosure, { backgroundColor: palette.muted }]}>
          <NativeIcon name={expanded ? "up" : "down"} color={palette.mutedForeground} size={15} />
        </View>)}
    </View>
    {amount && stacked && <View style={useCardPadding ? { marginHorizontal: -Math.max(0, cardPadding - 3) } : undefined}>
      <AmountLine value={amount} size="money" tone={tone} layout={amountLayout} />
    </View>}
  </>;
  const props = { style: [styles.row, { borderTopColor: palette.border }, selected && { backgroundColor: palette.accent }],
    onLayout: ({ nativeEvent }: Parameters<NonNullable<React.ComponentProps<typeof View>["onLayout"]>>[0]) => setWidth(nativeEvent.layout.width) };
  return <>
    {onPress ? <Pressable {...props} ref={target} onPress={() => { focus?.remember(target.current); onPress(); }} accessibilityRole="button"
      accessibilityState={{ selected, expanded }} accessibilityLabel={[title, subtitle, status, amount].filter(Boolean).join(", ")}
      accessibilityHint={accessibilityHint}>{content}</Pressable> : <View {...props}>{content}</View>}
    {amount && amountLayout.inspection && <AmountInspection value={amount} label={title} tone={tone} />}
  </>;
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

export function DetailFrame({ title, close, footer, children, closeLabel = "Back", closeDisabled, preview, contentRef, keyboardForm }: PropsWithChildren<{
  title: string; close: () => void; footer?: ReactNode; closeLabel?: string; closeDisabled?: boolean; preview?: boolean;
  contentRef?: Ref<ComponentRef<typeof ScrollView>>; keyboardForm?: boolean;
}>) {
  const { palette } = useAppearance();
  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : keyboardForm ? "height" : undefined}>
      <View style={[styles.detailHeader, { borderBottomColor: palette.border, backgroundColor: palette.surface }]}>
        <Action label={closeLabel} onPress={close} disabled={closeDisabled} icon={closeLabel === "Close" ? "close" : "back"} kind="icon" />
        <View style={{ flex: 1 }}><Copy variant="title" accessibilityRole="header">{title}</Copy></View>
      </View>
      {preview && <PreviewLabel />}
      <SuccessBanner inset />
      {keyboardForm ? <FormScrollView ref={contentRef} style={styles.formViewport} contentContainerStyle={styles.content}>
        {children}
      </FormScrollView> : <Content ref={contentRef} keyboardDismissMode="on-drag">{children}</Content>}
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

export function SelectionSheet({ title, children, close, initialFocus, restoreFocusTo, keyboardForm, fillViewport, footer }: PropsWithChildren<{
  title: string; close: () => void; initialFocus?: RefObject<NativeView | null>; restoreFocusTo?: RefObject<NativeView | null>;
  keyboardForm?: boolean; fillViewport?: boolean; footer?: ReactNode;
}>) {
  const { palette } = useAppearance();
  const focus = use(FocusScope);
  const [opener] = useState(() => focus?.previous() ?? null);
  const closeButton = useRef<NativeView>(null);
  useEffect(() => () => focusControl(() => restoreFocusTo ? restoreFocusTo.current : opener), [opener, restoreFocusTo]);
  return <Modal transparent animationType="none" onRequestClose={close}
    onShow={() => focusControl(() => initialFocus?.current ?? closeButton.current)}>
    <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end", backgroundColor: palette.scrim }}
      behavior={Platform.OS === "ios" ? "padding" : keyboardForm ? "height" : undefined}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} importantForAccessibility="no" />
      <SafeAreaView edges={["bottom", "left", "right"]} accessibilityViewIsModal onAccessibilityEscape={close} style={{
        height: fillViewport ? "85%" : undefined, maxHeight: "85%",
        borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: palette.surface,
      }}>
        <View style={[styles.detailHeader, { borderBottomColor: palette.border }]}>
          <View style={{ flex: 1 }}><Copy accessibilityRole="header" variant="heading">{title}</Copy></View>
          <Action label="Close" kind="icon" icon="close" onPress={close} controlRef={(view) => { closeButton.current = view; }} />
        </View>
        <FormFieldFocus.Provider value={null}>{children}</FormFieldFocus.Provider>
        {footer && <View style={[styles.detailFooter, { borderTopColor: palette.border }]}>{footer}</View>}
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}

export function Picker({ title, options, selected, choose, close, ordered, searchable = true }: {
  title: string; options: readonly Choice[]; selected?: string; choose: (id: string) => void; close: () => void; ordered?: boolean; searchable?: boolean;
}) {
  const [query, setQuery] = useState("");
  const list = useRef<FlatList<Choice>>(null);
  const visible = matchingPickerChoices(options, query, ordered);
  const dismiss = () => { Keyboard.dismiss(); close(); };
  return <SelectionSheet title={title} close={dismiss} keyboardForm={searchable} fillViewport={searchable}>
    {searchable && <View style={{ paddingHorizontal: tokens.space.gutter, paddingTop: 4 }}>
      <Field label="Search" value={query} onChangeText={(text) => {
        setQuery(text);
        list.current?.scrollToOffset({ offset: 0, animated: false });
      }} />
    </View>}
    <FlatList ref={list} style={searchable ? { flex: 1, minHeight: 0 } : undefined} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingTop: 4, gap: 3 }]}
      data={visible} keyExtractor={(item) => item.id}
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
export function Bar({ width, color, muted = false, minimumWidth }: {
  width: number; color?: Palette["charts"][number]; muted?: boolean; minimumWidth?: number;
}) {
  const { palette } = useAppearance();
  return <View importantForAccessibility="no-hide-descendants" style={{ backgroundColor: palette.muted, height: 7, borderRadius: 4 }}>
    <View style={{ width: percentWidth(width), minWidth: minimumWidth, backgroundColor: color ?? palette.primary,
      height: 7, borderRadius: 4, opacity: muted ? 0.62 : 1 }} />
  </View>;
}

export function MonthStepper({ label, previous, next, open }: { label: string; previous?: () => void; next?: () => void; open: () => void }) {
  const { palette } = useAppearance();
  return <View style={[styles.month, { backgroundColor: palette.surface, borderColor: palette.border }]}>
    <Action label="Previous month" icon="back" kind="icon" disabled={!previous} onPress={previous ?? (() => {})} />
    <View style={{ flex: 1 }}><Action label={label} kind="selector" onPress={open} integrated /></View>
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
  compactSelectorTarget: { minWidth: 48, minHeight: 48, justifyContent: "center" },
  compactSelectorSurface: { flexDirection: "row", alignItems: "center", borderRadius: tokens.radius.control, paddingVertical: 6 },
  compactSelectorLabel: { flexGrow: 1, includeFontPadding: false, textAlignVertical: "center" },
  selectorValue: { flex: 1, minWidth: 0 },
  selectorIndicator: { width: 16, flexShrink: 0, alignSelf: "center" },
  labelProbe: { position: "absolute", width: 0, height: 0, opacity: 0, overflow: "hidden" },
  labelProbeContent: { position: "absolute", top: 0, left: 0, width: 4096 },
  month: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  row: { borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48, justifyContent: "center", gap: 4, paddingVertical: 7 },
  rowLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 7 },
  rowBody: { flex: 1, minWidth: 0, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 7 },
  disclosure: { width: 22, height: 22, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  input: { paddingHorizontal: 10, paddingVertical: 8, fontSize: 16 },
  inputWell: { borderWidth: 1, borderRadius: tokens.radius.control },
  amountCurrency: { position: "absolute", top: 0, bottom: 0, justifyContent: "center" },
  formViewport: { flex: 1 },
  inspectedAmount: { marginHorizontal: -8 },
  detailHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 4, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  detailFooter: { paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
