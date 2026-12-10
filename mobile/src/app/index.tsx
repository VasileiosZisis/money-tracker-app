import { isRunningInExpoGo } from "expo";
import { Redirect } from "expo-router";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GoogleSignInProof } from "@/components/google-sign-in-proof";
import { AccountScreen } from "@/components/account-screen";
import { useConfiguredAccountGate } from "@/auth/account-gate";
import { designPreviewEnabled } from "@/design-preview/enabled";
import { useAppearance } from "@/theme/appearance";

export default function WelcomeScreen() {
  const { palette, fontsLoaded } = useAppearance();
  const showGoogleProof = __DEV__ && !isRunningInExpoGo();
  const accountGate = useConfiguredAccountGate();

  if (__DEV__ && designPreviewEnabled) return <Redirect href="/design-preview" />;
  if (accountGate?.session.getFinancialScope()) return <Redirect href="/dashboard" />;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.intro}>
          <Image
            accessible={false}
            source={require("../../assets/icon.png")}
            style={styles.icon}
          />
          <Text
            accessibilityRole="header"
            style={[
              styles.title,
              { color: palette.foreground },
              fontsLoaded && styles.titleFont,
            ]}
          >
            CashContour
          </Text>
          {!accountGate && <Text
            style={[
              styles.description,
              { color: palette.mutedForeground },
              fontsLoaded && styles.descriptionFont,
            ]}
          >
            This is the mobile development version.
          </Text>}
          {accountGate
            ? <AccountScreen {...accountGate} palette={palette} />
            : showGoogleProof && <GoogleSignInProof palette={palette} />}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  intro: {
    width: "100%",
    maxWidth: 420,
    alignItems: "center",
  },
  icon: {
    width: 80,
    height: 80,
    borderRadius: 22,
    marginBottom: 24,
  },
  title: {
    fontSize: 36,
    fontWeight: "600",
    textAlign: "center",
  },
  titleFont: {
    fontFamily: "Inter_600SemiBold",
    fontWeight: "normal",
  },
  description: {
    marginTop: 10,
    fontSize: 16,
    textAlign: "center",
  },
  descriptionFont: {
    fontFamily: "Inter_400Regular",
  },
});
