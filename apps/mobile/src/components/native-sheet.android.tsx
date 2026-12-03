import { Host } from "@expo/ui";
import {
  ModalBottomSheet,
  type ModalBottomSheetRef,
  RNHostView,
} from "@expo/ui/jetpack-compose";
import { useEffect, useEffectEvent, useRef } from "react";
import { StyleSheet } from "react-native";
import { useTheme } from "@/theme/theme";
import type { NativeSheetProps } from "./native-sheet";

export type { NativeSheetProps } from "./native-sheet";

/**
 * The Material 3 modal bottom sheet from Jetpack Compose, holding React
 * Native content. It drags down to close and its scrim fades in place.
 * Compose's own `ref.hide()` animates the sheet away, and `onClosed` runs
 * when it resolves, so a caller can open the next sheet after this one is
 * gone instead of stacking two.
 */
export function NativeSheet({ open, onClosed, children }: NativeSheetProps) {
  const { colors, scheme } = useTheme();
  const ref = useRef<ModalBottomSheetRef>(null);
  const closed = useRef(false);

  const finish = useEffectEvent(() => {
    if (closed.current) return;
    closed.current = true;
    onClosed();
  });

  useEffect(() => {
    if (open) return;
    const sheet = ref.current;
    if (!sheet) {
      finish();
      return;
    }
    sheet.hide().then(finish, finish);
  }, [open]);

  return (
    // Fills its parent with touches passing through, like the universal
    // BottomSheet's own Host. The sheet itself draws in a separate window.
    <Host
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      colorScheme={scheme}
      seedColor={colors.primary}
    >
      <ModalBottomSheet
        ref={ref}
        // Swipe, back and scrim taps end here after Compose has hidden it.
        onDismissRequest={finish}
        // Opens at the content's height. The partial state would cut a long
        // menu off at half the screen.
        skipPartiallyExpanded
        containerColor={colors.card}
        contentColor={colors.foreground}
      >
        <RNHostView matchContents={{ vertical: true }}>{children}</RNHostView>
      </ModalBottomSheet>
    </Host>
  );
}
