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
import { AccessibilityInfo, Platform } from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import type { Toast, Tone } from "./toast-shared";
import { ToastView } from "./toast-view";

type ToastApi = { show: (message: string, tone?: Tone) => void };

const ToastContext = createContext<ToastApi | null>(null);

// Longer than either exit, so the toast finishes leaving before its layer goes.
const LAYER_LINGER_MS = 350;

/**
 * One short message at a time above the tab bar, like the website's sonner
 * toasts (streak updates, "Link copied", errors after an action). Android
 * shows it as a Material snackbar and iOS draws its own (toast-view.tsx).
 * Screen readers hear it through an announcement.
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

export function useToast(): ToastApi {
  const api = use(ToastContext);
  if (!api) throw new Error("useToast must be used inside ToastProvider");
  return api;
}
