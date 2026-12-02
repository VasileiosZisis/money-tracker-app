import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { createSessionStorage } from "./session-storage";

export function createSecureSessionStorage(origin: string) {
  const namespace = Array.from(origin, (character) => character.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  const key = "cashcontour.session." + namespace;
  const marker = "cashcontour.session-marker." + namespace;
  const secureOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

  return createSessionStorage({
    readSessionMarker: () => AsyncStorage.getItem(marker),
    writeSessionMarker: (active) => AsyncStorage.setItem(marker, active ? "signed-in" : "signed-out"),
    readCredential: () => SecureStore.getItemAsync(key, secureOptions),
    writeCredential: (value) => SecureStore.setItemAsync(key, value, secureOptions),
    deleteCredential: () => SecureStore.deleteItemAsync(key, secureOptions),
  });
}
