import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Text } from "./text";

type Tone = "default" | "success" | "error";
type Toast = { id: number; message: string; tone: Tone };
type ToastApi = { show: (message: string, tone?: Tone) => void };

const ToastContext = createContext<ToastApi | null>(null);

const VISIBLE_MS = 2900;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
// Slides up into place and leaves the way it came, a bit faster than it
// arrived. A replacement runs both at once: the old toast sinks as the new
// one rises.
const ENTER = FadeInDown.duration(300).easing(EASE_OUT);
const EXIT = FadeOutDown.duration(250).easing(EASE_OUT);
// Reduced motion keeps the fade, which still says something changed, and
// drops the slide. `Never` stops Reanimated from skipping the fade too.
const ENTER_REDUCED = FadeIn.duration(200).reduceMotion(ReduceMotion.Never);
const EXIT_REDUCED = FadeOut.duration(150).reduceMotion(ReduceMotion.Never);
// Longer than either exit, so the toast finishes leaving before its layer goes.
const LAYER_LINGER_MS = 350;

/**
 * One short message at a time above the tab bar, like the website's sonner
 * toasts (streak updates, "Link copied", errors after an action). Screen
 * readers hear it through an announcement.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const nextId = useRef(0);
  const shownId = useRef<number | null>(null);
  // iOS only: whether the window-level layer is mounted, which outlives the
  // toast long enough for its exit animation.
  const [layer, setLayer] = useState(false);
  const layerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => () => clearTimeout(layerTimer.current), []);

  const show = useCallback((message: string, tone: Tone = "default") => {
    nextId.current += 1;
    shownId.current = nextId.current;
    clearTimeout(layerTimer.current);
    setLayer(true);
    setToast({ id: nextId.current, message, tone });
    AccessibilityInfo.announceForAccessibility(message);
  }, []);

  // Only clears the toast that timed out, never one that replaced it.
  const hide = useCallback((id: number) => {
    if (shownId.current !== id) return;
    shownId.current = null;
    setToast(null);
    layerTimer.current = setTimeout(() => setLayer(false), LAYER_LINGER_MS);
  }, []);

  const api = useMemo(() => ({ show }), [show]);
  const view = toast ? (
    <ToastView key={toast.id} toast={toast} onDone={hide} />
  ) : null;

  return (
    <ToastContext value={api}>
      {children}
      {Platform.OS !== "ios" ? (
        view
      ) : layer ? (
        // iOS presents sheets and modals above the app's root view, so a
        // toast drawn there would sit behind them. This layer is added to
        // the window when the toast appears, on top of any open sheet. It
        // isn't modal, so VoiceOver can still reach the screen.
        <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>
          {view}
        </FullWindowOverlay>
      ) : null}
    </ToastContext>
  );
}

function ToastView({
  toast,
  onDone,
}: {
  toast: Toast;
  onDone: (id: number) => void;
}) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  // Rides above the keyboard, so an error from a composer isn't hidden
  // under it. `height` runs from 0 down to minus the keyboard height.
  const keyboard = useReanimatedKeyboardAnimation();
  const lift = useAnimatedStyle(() => ({
    bottom: Math.max(insets.bottom, -keyboard.height.get()) + 72,
  }));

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

export function useToast(): ToastApi {
  const api = use(ToastContext);
  if (!api) throw new Error("useToast must be used inside ToastProvider");
  return api;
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
