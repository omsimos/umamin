import NativeSegmentedControl from "@expo/ui/community/segmented-control";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";

export type SegmentedControlProps<T extends string> = {
  /** `badge` marks a segment with new activity (the inbox's unread dots). */
  options: readonly { value: T; label: string; badge?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
};

/**
 * A two- or three-way switch: the system segmented control on iOS (a SwiftUI
 * segmented picker) with the brand color on the selected segment. Android
 * uses Material 3 segmented buttons in segmented-control.android.tsx.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const { colors, scheme } = useTheme();
  return (
    <NativeSegmentedControl
      // A segmented picker's labels are plain text, so new activity shows as
      // a dot character after the label.
      values={options.map((o) => (o.badge ? `${o.label} •` : o.label))}
      selectedIndex={options.findIndex((o) => o.value === value)}
      onChange={({ nativeEvent }) => {
        const next = options[nativeEvent.selectedSegmentIndex];
        if (!next || next.value === value) return;
        haptics.tap();
        onChange(next.value);
      }}
      tintColor={colors.primary}
      appearance={scheme}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
