import { FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useFinance } from "./finance-context";
import { FinanceButton } from "./read-states";

export type FilterOption = { id: string | null; label: string; detail?: string };

export function TransactionFilter({ title, options, selected, onSelect, onClose }: {
  title: string;
  options: FilterOption[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  const { palette, fontsLoaded } = useFinance();
  return (
    <Modal animationType="none" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView accessibilityViewIsModal style={[styles.screen, { backgroundColor: palette.background }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.foreground, fontFamily: fontsLoaded ? "Inter_600SemiBold" : undefined }]}>
            {title}
          </Text>
          <FinanceButton label="Close" onPress={onClose} />
        </View>
        <FlatList
          data={options}
          keyExtractor={({ id }) => id === null ? "all" : "record:" + id}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: selected === item.id, checked: selected === item.id }}
              style={[styles.option, { backgroundColor: selected === item.id ? palette.accent : palette.card, borderColor: palette.border }]}
              onPress={() => onSelect(item.id)}
            >
              <Text style={{ color: palette.foreground }}>{item.label}</Text>
              {item.detail && <Text style={{ color: palette.mutedForeground }}>{item.detail}</Text>}
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 12 },
  title: { fontSize: 24, flexShrink: 1 },
  option: { minHeight: 52, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, marginBottom: 8, justifyContent: "center" },
});
