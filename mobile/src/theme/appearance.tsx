import AsyncStorage from "@react-native-async-storage/async-storage";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { useFonts } from "expo-font";
import { createContext, use, useEffect, useState, type PropsWithChildren } from "react";
import { Appearance, useColorScheme } from "react-native";

import { colors, type Palette } from "./colors";
import { createPreferencePersistence, type Preference } from "./preference-persistence";

const preferenceKey = "cashcontour.appearance";
export { appearances } from "./preference-persistence";
const Theme = createContext<{
  palette: Palette;
  dark: boolean;
  fontsLoaded: boolean;
  preference: Preference;
  choose: (value: Preference) => void;
} | null>(null);

export function AppearanceProvider({ children }: PropsWithChildren) {
  const scheme = useColorScheme();
  const [preference, setPreference] = useState<Preference>("System");
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_600SemiBold, JetBrainsMono_500Medium });
  const [persistence] = useState(() => createPreferencePersistence(
    () => AsyncStorage.getItem(preferenceKey), (value) => AsyncStorage.setItem(preferenceKey, value)));
  useEffect(() => persistence.restore(setPreference), [persistence]);
  useEffect(() => () => Appearance.setColorScheme("auto"), []);
  useEffect(() => {
    Appearance.setColorScheme(preference === "System" ? "auto" : preference === "Dark" ? "dark" : "light");
  }, [preference]);
  const dark = preference === "System" ? scheme === "dark" : preference === "Dark";
  function choose(value: Preference) {
    setPreference(value);
    void persistence.save(value);
  }
  return <Theme.Provider value={{ palette: colors[dark ? "dark" : "light"], dark, fontsLoaded, preference, choose }}>{children}</Theme.Provider>;
}
export function useAppearance() {
  const theme = use(Theme);
  if (!theme) throw new Error("Missing appearance provider");
  return theme;
}
