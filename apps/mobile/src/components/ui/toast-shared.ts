import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  ReduceMotion,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type Tone = "default" | "success" | "error";
export type Toast = { id: number; message: string; tone: Tone };

export const VISIBLE_MS = 2900;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
// Slides up into place and leaves the way it came, a bit faster than it
// arrived. A replacement runs both at once: the old toast sinks as the new
// one rises.
export const ENTER = FadeInDown.duration(300).easing(EASE_OUT);
export const EXIT = FadeOutDown.duration(250).easing(EASE_OUT);
// Reduced motion keeps the fade, which still says something changed, and
// drops the slide. `Never` stops Reanimated from skipping the fade too.
export const ENTER_REDUCED = FadeIn.duration(200).reduceMotion(
  ReduceMotion.Never,
);
export const EXIT_REDUCED = FadeOut.duration(150).reduceMotion(
  ReduceMotion.Never,
);

/**
 * Rides above the keyboard, so an error from a composer isn't hidden under
 * it. `height` runs from 0 down to minus the keyboard height.
 */
export function useToastLift() {
  const insets = useSafeAreaInsets();
  const keyboard = useReanimatedKeyboardAnimation();
  return useAnimatedStyle(() => ({
    bottom: Math.max(insets.bottom, -keyboard.height.get()) + 72,
  }));
}
