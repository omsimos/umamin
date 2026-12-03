import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * How the post, note and group composers open: a full-height form sheet on
 * iOS, and a full-screen dialog on Android (Material's pattern for compose
 * flows). Android's form sheet can always be swiped away, since
 * react-native-screens makes it hideable whatever gestureEnabled says, so it
 * can't protect a draft. A full-screen dialog leaves only Back and Cancel,
 * which usePreventRemove can stop.
 *
 * The composers draw their own Cancel/Post bar either way: sheets get no
 * native header on Android.
 */
export const COMPOSER_PRESENTATION =
  Platform.OS === "ios"
    ? {
        presentation: "formSheet" as const,
        headerShown: false,
        sheetAllowedDetents: [1],
        sheetGrabberVisible: true,
      }
    : {
        presentation: "modal" as const,
        headerShown: false,
        animation: "slide_from_bottom" as const,
      };

/** Extra top padding for a composer's bar: the status bar, on Android only. */
export function useComposerTopInset(): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === "android" ? insets.top : 0;
}
