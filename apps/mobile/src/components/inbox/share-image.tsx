import * as Sharing from "expo-sharing";
import {
  type ComponentRef,
  type ReactNode,
  type RefObject,
  useCallback,
  useRef,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { Text, useToast } from "@/components/ui";
import { PUBLIC_SITE_URL } from "@/lib/config";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

const CARD_WIDTH = 360;

/**
 * Renders `children` off screen and shares a PNG of it through the native
 * share sheet, the app's version of the website's "Save image". The card is
 * always mounted so a capture never waits for a layout pass.
 */
export function useShareImage() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const share = useCallback(async () => {
    if (!ref.current || busy) return;
    setBusy(true);
    try {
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
        dialogTitle: "Share message",
      });
    } catch {
      toast.show("Couldn't make the image. Try again.", "error");
    } finally {
      setBusy(false);
    }
  }, [busy, toast]);

  return { ref, share, busy };
}

export function OffscreenShareCard({
  shotRef,
  children,
}: {
  shotRef: RefObject<ComponentRef<typeof View> | null>;
  children: ReactNode;
}) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.offscreen}
    >
      <View ref={shotRef} collapsable={false}>
        {children}
      </View>
    </View>
  );
}

/** The image a received message shares as: the question, the message, the link. */
export function MessageShareCard({
  question,
  content,
  username,
}: {
  question: string;
  content: string;
  username?: string;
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
        <Text variant="heading" style={styles.center}>
          {question}
        </Text>
        <View style={[styles.body, { backgroundColor: colors.muted }]}>
          <Text variant="body">{content}</Text>
        </View>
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
          {username ? (
            <Text variant="caption" tone="muted">
              {PUBLIC_SITE_URL.replace(/^https:\/\/(www\.)?/, "")}/to/
              {username}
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
  center: { textAlign: "center" },
  body: { padding: space.lg, borderRadius: radius.lg },
  brand: { alignItems: "center", gap: 2 },
});
