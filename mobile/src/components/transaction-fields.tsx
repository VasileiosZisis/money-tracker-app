import { useState, type ComponentRef, type Ref } from "react";
import { Keyboard, Platform, View, type LayoutChangeEvent, type TextInput } from "react-native";

import { Action, Card, Copy, Field } from "./native-ui";

type TransactionFieldsProps = {
  amount: string; date: string; source: string; note: string;
  update: (key: "amount" | "date" | "source" | "note", value: string) => void;
  category: string; subcategory: string; chooseCategory: () => void; chooseSubcategory: () => void;
  chooseDate: () => void; currency: string; amountRef?: Ref<ComponentRef<typeof TextInput>>; autoFocus?: boolean; disabled?: boolean;
  sourceRef?: Ref<ComponentRef<typeof TextInput>>; noteRef?: Ref<ComponentRef<typeof TextInput>>;
  canChooseCategory?: boolean; canChooseSubcategory?: boolean;
  onClassificationLayout?: (event: LayoutChangeEvent) => void;
  classificationRef?: (field: "categoryId" | "subcategoryId" | "localDate", view: ComponentRef<typeof View> | null) => void;
  errors?: Partial<Record<"amount" | "date" | "category" | "subcategory" | "source" | "note", string>>;
};
export function TransactionFields({
  amount, date, source, note, update, category, subcategory, chooseCategory, chooseSubcategory, chooseDate,
  currency, amountRef, sourceRef, noteRef, autoFocus, disabled, canChooseCategory = true, canChooseSubcategory = true, errors,
  onClassificationLayout, classificationRef,
}: TransactionFieldsProps) {
  const [amountFocused, setAmountFocused] = useState(false);
  return <>
    <Card>
      <Field label={`Amount · ${currency}`} amount currency={currency} value={amount} onChangeText={(text) => update("amount", text)}
        inputRef={amountRef} autoFocus={autoFocus} keyboardType="decimal-pad" returnKeyType="done"
        onFocus={() => setAmountFocused(true)} onBlur={() => setAmountFocused(false)}
        maxLength={16} placeholder="0.00" editable={!disabled} error={errors?.amount} />
      {Platform.OS === "ios" && amountFocused && <Action label="Dismiss keyboard" kind="text" onPress={Keyboard.dismiss} />}
    </Card>
    <View onLayout={onClassificationLayout}><Card title="Classification and date">
      <Action label={category} fieldLabel="Category" kind="selector" onPress={chooseCategory} disabled={disabled || !canChooseCategory}
        controlRef={(view) => classificationRef?.("categoryId", view)} />
      {errors?.category && <Copy tone="destructive" accessibilityLiveRegion="polite">{errors.category}</Copy>}
      <Action label={subcategory} fieldLabel="Subcategory · optional" kind="selector" onPress={chooseSubcategory} disabled={disabled || !canChooseSubcategory}
        controlRef={(view) => classificationRef?.("subcategoryId", view)} />
      {errors?.subcategory && <Copy tone="destructive" accessibilityLiveRegion="polite">{errors.subcategory}</Copy>}
      <Action label={date} fieldLabel="Transaction date" kind="selector" onPress={chooseDate} disabled={disabled}
        controlRef={(view) => classificationRef?.("localDate", view)} />
      {errors?.date && <Copy tone="destructive" accessibilityLiveRegion="polite">{errors.date}</Copy>}
    </Card></View>
    <Card title="Optional details">
      <Field label="Source" value={source} inputRef={sourceRef} onChangeText={(text) => update("source", text)} maxLength={120} editable={!disabled} error={errors?.source} />
      <Field label="Note" value={note} inputRef={noteRef} onChangeText={(text) => update("note", text)} maxLength={500} multiline editable={!disabled} error={errors?.note} />
    </Card>
  </>;
}
