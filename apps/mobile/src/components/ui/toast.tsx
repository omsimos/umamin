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
import { AccessibilityInfo, StyleSheet } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  ReduceMotion,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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

/**
 * One short message at a time above the tab bar, like the website's sonner
 * toasts (streak updates, "Link copied", errors after an action). Screen
 * readers hear it through an announcement.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const nextId = useRef(0);

  const show = useCallback((message: string, tone: Tone = "default") => {
    nextId.current += 1;
    setToast({ id: nextId.current, message, tone });
    AccessibilityInfo.announceForAccessibility(message);
  }, []);

  // Only clears the toast that timed out, never one that replaced it.
  const hide = useCallback(
    (id: number) =>
      setToast((current) => (current?.id === id ? null : current)),
    [],
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext value={api}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={hide} /> : null}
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

  useEffect(() => {
    const timer = setTimeout(() => onDone(toast.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast.id, onDone]);

  const bg = scheme === "dark" ? "#27272a" : "#18181b";
  const accent =
    toast.tone === "error"
      ? colors.destructive
      : toast.tone === "success"
        ? colors.primary
        : bg;

  return (
    <Animated.View
      pointerEvents="none"
      entering={reduceMotion ? ENTER_REDUCED : ENTER}
      exiting={reduceMotion ? EXIT_REDUCED : EXIT}
      style={[
        styles.toast,
        {
          bottom: insets.bottom + 72,
          backgroundColor: bg,
          borderLeftColor: accent,
        },
      ]}
    >
      <Text variant="label" style={{ color: "#fafafa" }}>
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
    borderLeftWidth: 4,
  },
});
