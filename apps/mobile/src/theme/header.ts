import { Platform } from "react-native";

/**
 * The header style for a screen with a large title. iOS 26 draws a large
 * title invisible when the header has a background color (expo-router's
 * useHeaderConfigProps says so, and falls back to a transparent background
 * when none is set). So iOS gets no color and the system bar, and Android,
 * which has no large title, keeps the theme's background.
 */
export function largeTitleHeaderStyle(background: string) {
  return Platform.OS === "ios" ? {} : { backgroundColor: background };
}
