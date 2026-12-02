import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Text } from "./text";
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
 * iOS has no system toast, so it draws its own. Android shows a Material
 * snackbar from toast-view.android.tsx.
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

  useEffect(() => {
    const timer = setTimeout(() => onDone(toast.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast.id, onDone]);

  const bg = scheme === "dark" ? "#27272a" : "#18181b";
  // A dot marks errors and successes. A colored left border bent around the
  // rounded corner into a crescent.
  const accent =
    toast.tone === "error"
      ? colors.destructive
      : toast.tone === "success"
        ? colors.primary
        : null;

  return (
    <Animated.View
      pointerEvents="none"
      entering={reduceMotion ? ENTER_REDUCED : ENTER}
      exiting={reduceMotion ? EXIT_REDUCED : EXIT}
      style={[styles.toast, { backgroundColor: bg }, lift]}
    >
      {accent ? (
        <View style={[styles.dot, { backgroundColor: accent }]} />
      ) : null}
      <Text variant="label" style={styles.message}>
        {toast.message}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: space.lg,
    right: space.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  message: { flex: 1, color: "#fafafa" },
});
