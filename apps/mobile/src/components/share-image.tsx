import type { ContentLabel } from "@umamin/contracts/types";
import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { isCoverRevealed } from "@/components/content-cover";
import { Text, useToast } from "@/components/ui";
import {
  type AssetGate,
  createAssetGate,
  displayLink,
  isHiddenByCover,
} from "@/lib/share-image";
import { useMeUser } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

const CARD_WIDTH = 360;
// A card whose image never settles (offline, a dead link) still shares, just
// without that picture, rather than leaving the menu stuck.
const ASSET_TIMEOUT_MS = 4000;

type ShotRef = RefObject<ComponentRef<typeof View> | null>;
type Toast = ReturnType<typeof useToast>;

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The one capture path: a PNG of the view behind `ref`, handed to the native
 * share sheet, which also has Save Image. This is the app's version of the
 * website's "Save image".
 */
async function captureAndShare(
  ref: ShotRef,
  dialogTitle: string,
  toast: Toast,
) {
  if (!ref.current) return;
  try {
    // Loaded on first share rather than at startup: the feed, notes and
    // inbox all import this file, but few sessions ever share an image.
    const [{ captureRef }, Sharing] = await Promise.all([
      import("react-native-view-shot"),
      import("expo-sharing"),
    ]);
    const uri = await captureRef(ref, {
      format: "png",
      quality: 1,
      result: "tmpfile",
    });
    if (!(await Sharing.isAvailableAsync())) {
      toast.show("Sharing isn't available on this device.", "error");
      return;
    }
    await Sharing.shareAsync(uri, {
      mimeType: "image/png",
      UTI: "public.png",
      dialogTitle,
    });
  } catch {
    toast.show("Couldn't make the image. Try again.", "error");
  }
}

/**
 * For a screen that keeps its card mounted (the message thread): render
 * `OffscreenShareCard` with `ref` and call `share`. A capture never waits for
 * a layout pass.
 */
export function useShareImage(dialogTitle = "Share message") {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const share = useCallback(async () => {
    if (!ref.current || busy) return;
    setBusy(true);
    try {
      await captureAndShare(ref, dialogTitle, toast);
    } finally {
      setBusy(false);
    }
  }, [busy, dialogTitle, toast]);

  return { ref, share, busy };
}

type Job = { card: ReactNode; gate: AssetGate; layout: () => void };

const GateContext = createContext<AssetGate | null>(null);

/**
 * For list rows, where an always-mounted copy of every card would double the
 * list's work: `share(card)` mounts the card off screen, waits for its layout
 * and its images, captures it and unmounts it. Render `host` once inside the
 * calling component.
 */
export function useShareImageOnDemand() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const toast = useToast();
  const running = useRef(false);
  const [job, setJob] = useState<Job | null>(null);

  const share = useCallback(
    async (card: ReactNode, dialogTitle: string) => {
      if (running.current) return;
      running.current = true;
      const gate = createAssetGate();
      // Taken before mount, so the gate can't open until the card has laid
      // out, by which time every image inside it has taken its own hold.
      const layout = gate.hold();
      setJob({ card, gate, layout });
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          gate.ready,
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, ASSET_TIMEOUT_MS);
          }),
        ]);
        clearTimeout(timer);
        // A loaded image draws on the next frame, not the instant it loads.
        await nextFrame();
        await nextFrame();
        await captureAndShare(ref, dialogTitle, toast);
      } finally {
        running.current = false;
        setJob(null);
      }
    },
    [toast],
  );

  const host = job ? (
    <GateContext.Provider value={job.gate}>
      <OffscreenShareCard shotRef={ref} onLayout={job.layout}>
        {job.card}
      </OffscreenShareCard>
    </GateContext.Provider>
  ) : null;

  return { share, busy: job !== null, host };
}

/**
 * Inside an on-demand share card, call this from a remote image and run the
 * returned function from its onLoad and onError, so the capture waits for it.
 * Outside a share card it does nothing.
 */
export function useShareAssetHold() {
  const gate = useContext(GateContext);
  const release = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    if (!gate) return;
    const done = gate.hold();
    release.current = done;
    return done;
  }, [gate]);
  return useCallback(() => release.current(), []);
}

/**
 * Asks whether Uma's cover hides an item from this viewer, so a menu can
 * leave out "Share as image" instead of drawing hidden content.
 */
export function useIsHiddenByCover() {
  const user = useMeUser();
  return useCallback(
    (item: {
      label: ContentLabel | null | undefined;
      revealKey: string;
      isOwn: boolean;
      coverDrama?: boolean;
    }) =>
      isHiddenByCover({
        label: item.label,
        isOwn: item.isOwn,
        coverDrama: item.coverDrama,
        revealed: isCoverRevealed(item.revealKey),
        hideDrama: user?.hideDrama,
      }),
    [user?.hideDrama],
  );
}

export function OffscreenShareCard({
  shotRef,
  onLayout,
  children,
}: {
  shotRef: ShotRef;
  onLayout?: () => void;
  children: ReactNode;
}) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.offscreen}
    >
      <View ref={shotRef} collapsable={false} onLayout={onLayout}>
        {children}
      </View>
    </View>
  );
}

/**
 * The frame every share image uses: the card on the app background, signed
 * with the wordmark and, when there is one, the link to the item.
 */
export function ShareCardFrame({
  link,
  children,
}: {
  // A full URL; it prints without the scheme.
  link?: string | null;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.frame, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        {children}
        <View style={styles.brand}>
          <Text
            style={{
              fontFamily: fonts.display,
              fontSize: 16,
              color: colors.primary,
            }}
          >
            umamin
          </Text>
          {link ? (
            <Text variant="caption" tone="muted">
              {displayLink(link)}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  offscreen: {
    position: "absolute",
    top: 0,
    left: -10_000,
    width: CARD_WIDTH,
  },
  frame: { padding: space.xl },
  card: {
    gap: space.lg,
    padding: space.xl,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  brand: { alignItems: "center", gap: 2 },
});
