import { useState, type ComponentRef, type Ref } from "react";
import { Keyboard, Platform, type TextInput } from "react-native";

import { Action, Card, Copy, Field } from "./native-ui";

type TransactionFieldsProps = {
  amount: string; date: string; source: string; note: string;
  update: (key: "amount" | "date" | "source" | "note", value: string) => void;
  category: string; subcategory: string; chooseCategory: () => void; chooseSubcategory: () => void;
  chooseDate: () => void; currency: string; amountRef?: Ref<ComponentRef<typeof TextInput>>; autoFocus?: boolean; disabled?: boolean;
  canChooseCategory?: boolean; canChooseSubcategory?: boolean;
  errors?: Partial<Record<"amount" | "date" | "category" | "subcategory" | "source" | "note", string>>;
};
export function TransactionFields({
  amount, date, source, note, update, category, subcategory, chooseCategory, chooseSubcategory, chooseDate,
  currency, amountRef, autoFocus, disabled, canChooseCategory = true, canChooseSubcategory = true, errors,
}: TransactionFieldsProps) {
  const [amountFocused, setAmountFocused] = useState(false);
  return <>
    <Card>
      <Field label={`Amount · ${currency}`} amount value={amount} onChangeText={(text) => update("amount", text)}
        inputRef={amountRef} autoFocus={autoFocus} keyboardType="decimal-pad" returnKeyType="done"
        onFocus={() => setAmountFocused(true)} onBlur={() => setAmountFocused(false)}
        maxLength={16} placeholder="0.00" editable={!disabled} error={errors?.amount} />
      {Platform.OS === "ios" && amountFocused && <Action label="Dismiss keyboard" onPress={Keyboard.dismiss} />}
    </Card>
    <Card title="Classification and date">
      <Copy variant="small" tone="mutedForeground">Category</Copy>
      <Action label={category} onPress={chooseCategory} disabled={disabled || !canChooseCategory} />
      {errors?.category && <Copy tone="destructive" accessibilityLiveRegion="polite">{errors.category}</Copy>}
      <Copy variant="small" tone="mutedForeground">Subcategory · optional</Copy>
      <Action label={subcategory} onPress={chooseSubcategory} disabled={disabled || !canChooseSubcategory} />
      {errors?.subcategory && <Copy tone="destructive" accessibilityLiveRegion="polite">{errors.subcategory}</Copy>}
      <Copy variant="small" tone="mutedForeground">Transaction date</Copy>
      <Action label={date} onPress={chooseDate} disabled={disabled} />
      {errors?.date && <Copy tone="destructive" accessibilityLiveRegion="polite">{errors.date}</Copy>}
    </Card>
    <Card title="Optional details">
      <Field label="Source" value={source} onChangeText={(text) => update("source", text)} maxLength={120} editable={!disabled} error={errors?.source} />
      <Field label="Note" value={note} onChangeText={(text) => update("note", text)} maxLength={500} multiline editable={!disabled} error={errors?.note} />
    </Card>
  </>;
}
