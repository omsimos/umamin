import {
  Host,
  Snackbar,
  SnackbarHost,
  type SnackbarHostRef,
} from "@expo/ui/jetpack-compose";
import { fillMaxWidth } from "@expo/ui/jetpack-compose/modifiers";
import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import {
  ENTER,
  ENTER_REDUCED,
  EXIT,
  EXIT_REDUCED,
  type Toast,
  useToastLift,
  VISIBLE_MS,
} from "./toast-shared";

/**
 * A Material 3 snackbar from Jetpack Compose in the inverse neutral colors
 * Material gives snackbars, so it reads the same over any screen and isn't
 * tinted by the brand or the wallpaper. Every tone looks the same: a snackbar
 * has no slot for an accent next to its message.
 */
export function ToastView({
  toast,
  onDone,
}: {
  toast: Toast;
  onDone: (id: number) => void;
}) {
  const { colors, scheme } = useTheme();
  const reduceMotion = useReducedMotion();
  const lift = useToastLift();
  const host = useRef<SnackbarHostRef>(null);
  const shown = useRef(false);

  // Compose's shortest duration is 4 seconds and a new message would queue
  // behind the current one. Each toast gets its own host instead, shown until
  // the timer unmounts it, so a new toast replaces the old at once.
  const showOnce = () => {
    if (shown.current || !host.current) return;
    shown.current = true;
    // Unmounting the host ends the call, which isn't an error here.
    host.current
      .showSnackbar({ message: toast.message, duration: "indefinite" })
      .catch(() => {});
  };

  useEffect(() => {
    const timer = setTimeout(() => onDone(toast.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast.id, onDone]);

  return (
    <Animated.View
      pointerEvents="none"
      // The provider announces the message. Hiding the snackbar, which is a
      // live region, keeps TalkBack from reading it twice.
      importantForAccessibility="no-hide-descendants"
      entering={reduceMotion ? ENTER_REDUCED : ENTER}
      exiting={reduceMotion ? EXIT_REDUCED : EXIT}
      style={[styles.toast, lift]}
    >
      <Host
        matchContents={{ vertical: true }}
        colorScheme={scheme}
        // The lift above already clears the keyboard.
        ignoreSafeAreaKeyboardInsets
        // The host can only show a snackbar once its native view exists,
        // which an effect can run ahead of.
        onLayoutContent={showOnce}
      >
        <SnackbarHost ref={host} modifiers={[fillMaxWidth()]}>
          <Snackbar
            containerColor={colors.foreground}
            contentColor={colors.background}
          />
        </SnackbarHost>
      </Host>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { position: "absolute", left: space.lg, right: space.lg },
});
