import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { useFinance } from "./finance-context";

export function FinanceButton({ label, onPress, disabled = false, selected, accessibilityLabel, primary = false }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  primary?: boolean;
}) {
  const { palette, fontsLoaded } = useFinance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, {
        borderColor: primary || selected ? palette.primary : palette.border,
        backgroundColor: primary ? palette.primary : selected ? palette.accent : palette.card,
        opacity: disabled || pressed ? 0.6 : 1,
      }]}
    >
      <Text style={{ color: primary ? palette.primaryForeground : palette.primary, fontFamily: fontsLoaded ? "Inter_600SemiBold" : undefined }}>{label}</Text>
    </Pressable>
  );
}

export function ReadMessage({ message, busy, onRetry, retryLabel = "Try again" }: {
  message: string;
  busy?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const { palette, fontsLoaded } = useFinance();
  return (
    <View style={styles.message} accessibilityLiveRegion="polite">
      {busy && <ActivityIndicator color={palette.primary} />}
      <Text style={{ color: palette.mutedForeground, fontFamily: fontsLoaded ? "Inter_400Regular" : undefined }}>{message}</Text>
      {onRetry && <FinanceButton label={retryLabel} onPress={onRetry} />}
    </View>
  );
}

export function FinancialSessionMessage() {
  const { recovering, retryAccount } = useFinance();
  return <ReadMessage message={recovering ? "Checking your session…" : "Couldn’t verify your session."}
    busy={recovering} onRetry={recovering ? undefined : retryAccount} />;
}

const styles = StyleSheet.create({
  button: { minHeight: 48, minWidth: 48, paddingVertical: 11, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  message: { alignItems: "center", justifyContent: "center", paddingVertical: 16, paddingHorizontal: 12, gap: 12 },
});
