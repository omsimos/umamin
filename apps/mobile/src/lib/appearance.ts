import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import {
  type AppearancePref,
  colorSchemeOverride,
  parseAppearancePref,
} from "./appearance-pref";

// A device setting, not an account one, so it survives signing out.
const KEY = "umamin.appearance";

function readSaved(): AppearancePref {
  try {
    return parseAppearancePref(SecureStore.getItem(KEY));
  } catch {
    return "system";
  }
}

// Read synchronously as the module loads, before the first render, so a
// forced theme never flashes the system one first.
let current = readSaved();
if (current !== "system")
  Appearance.setColorScheme(colorSchemeOverride(current));

const listeners = new Set<() => void>();

/**
 * Sets the app's light or dark mode. Appearance.setColorScheme drives
 * useColorScheme (and so ThemeProvider) and the native parts too: tab bar,
 * alerts and the keyboard.
 */
export function setAppearancePref(pref: AppearancePref) {
  if (pref === current) return;
  current = pref;
  Appearance.setColorScheme(colorSchemeOverride(pref));
  for (const listener of listeners) listener();
  void SecureStore.setItemAsync(KEY, pref).catch(() => null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppearancePref(): AppearancePref {
  return useSyncExternalStore(subscribe, () => current);
}
