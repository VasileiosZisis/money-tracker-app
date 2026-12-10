import AsyncStorage from "@react-native-async-storage/async-storage";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { useFonts } from "expo-font";
import { createContext, use, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { Appearance, useColorScheme } from "react-native";

import { colors, type Palette } from "./colors";

const preferenceKey = "cashcontour.appearance";
export const appearances = ["System", "Light", "Dark"] as const;
type Preference = typeof appearances[number];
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
  const changed = useRef(false);
  const write = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(preferenceKey).then((value) => {
      if (!active || changed.current) return;
      if (value === "System" || value === "Light" || value === "Dark") setPreference(value);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  useEffect(() => {
    Appearance.setColorScheme(preference === "System" ? "auto" : preference === "Dark" ? "dark" : "light");
    return () => { Appearance.setColorScheme("auto"); };
  }, [preference]);
  const dark = preference === "System" ? scheme === "dark" : preference === "Dark";
  function choose(value: Preference) {
    changed.current = true;
    setPreference(value);
    write.current = write.current.then(() => AsyncStorage.setItem(preferenceKey, value)).catch(() => undefined);
  }
  return <Theme.Provider value={{ palette: colors[dark ? "dark" : "light"], dark, fontsLoaded, preference, choose }}>{children}</Theme.Provider>;
}
export function useAppearance() {
  const theme = use(Theme);
  if (!theme) throw new Error("Missing appearance provider");
  return theme;
}
