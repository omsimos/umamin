import { Platform } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import { interpolate, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space } from "@/theme/tokens";

/**
 * Bottom padding for a bar docked under a screen's content, as an animated
 * style for a Reanimated view. The padding grows with the keyboard frame by
 * frame, so the bar rides on top of it and the content above shrinks.
 *
 * The keyboard height counts from the bottom of the screen, so this only
 * works when the bar's screen runs to the bottom edge. Every screen with a
 * docked bar does, including an iOS form sheet, whose frame starts below the
 * top of the screen; a KeyboardAvoidingView would have to measure that gap.
 *
 * With the keyboard closed the bar clears the home indicator. The keyboard
 * covers that area while it's up, so that part of the padding shrinks to
 * `min` as the keyboard opens. iOS reserves room around its home indicator,
 * but Android's gesture inset is only the handle's strip, so on Android the
 * bar keeps `min` above it instead of sitting flush on the handle.
 */
export function useDockedBarPadding(min: number = space.sm) {
  const insets = useSafeAreaInsets();
  const { height, progress } = useReanimatedKeyboardAnimation();
  const closed =
    Platform.OS === "android"
      ? insets.bottom + min
      : Math.max(insets.bottom, min);
  return useAnimatedStyle(() => ({
    // `height` runs from 0 down to minus the keyboard height.
    paddingBottom:
      -height.get() + interpolate(progress.get(), [0, 1], [closed, min]),
  }));
}
