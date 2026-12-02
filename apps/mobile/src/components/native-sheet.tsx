import { BottomSheet, RNHostView } from "@expo/ui";
import { type ReactElement, useEffect, useEffectEvent, useRef } from "react";
import { useTheme } from "@/theme/theme";

export type NativeSheetProps = {
  /** Set to false to animate the sheet away. It can't be reopened. */
  open: boolean;
  /** Runs once when the sheet is gone, whether the person or `open` closed it. */
  onClosed: () => void;
  /** React Native content, sized to its own height. */
  children: ReactElement;
};

// About as long as the system sheet takes to slide away.
const DISMISS_MS = 350;

/**
 * A system sheet holding React Native content: a SwiftUI sheet sized to its
 * content on iOS. Android uses the Material 3 sheet in
 * native-sheet.android.tsx. Mount it to show it and key it per use, since
 * each instance closes once.
 */
export function NativeSheet({ open, onClosed, children }: NativeSheetProps) {
  const { colors } = useTheme();
  const closed = useRef(false);

  const finish = useEffectEvent(() => {
    if (closed.current) return;
    closed.current = true;
    onClosed();
  });

  useEffect(() => {
    if (open) return;
    // SwiftUI has no completion for a dismissal the app starts, so wait out
    // the animation before the caller presents anything else.
    const timer = setTimeout(finish, DISMISS_MS);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <BottomSheet
      isPresented={open}
      onDismiss={finish}
      containerColor={colors.card}
      contentPadding={{ top: 8 }}
    >
      <RNHostView matchContents={{ vertical: true }}>{children}</RNHostView>
    </BottomSheet>
  );
}
