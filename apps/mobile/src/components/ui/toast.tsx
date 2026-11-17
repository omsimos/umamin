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
import { AccessibilityInfo, Animated, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Text } from "./text";

type Tone = "default" | "success" | "error";
type Toast = { id: number; message: string; tone: Tone };
type ToastApi = { show: (message: string, tone?: Tone) => void };

const ToastContext = createContext<ToastApi | null>(null);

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

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext value={api}>
      {children}
      {toast ? (
        <ToastView key={toast.id} toast={toast} onDone={() => setToast(null)} />
      ) : null}
    </ToastContext>
  );
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.sequence([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.delay(2600),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]);
    anim.start(({ finished }) => finished && onDone());
    return () => anim.stop();
  }, [opacity, onDone]);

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
      style={[
        styles.toast,
        {
          opacity,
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
