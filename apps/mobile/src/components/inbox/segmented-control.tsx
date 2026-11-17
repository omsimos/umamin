import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/**
 * A segmented control in the platform style, built from Pressables so it
 * themes with the app and needs no extra native module.
 */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
}: {
  segments: readonly { value: T; label: string; badge?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.track, { backgroundColor: colors.muted }]}
    >
      {segments.map((segment) => {
        const selected = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={
              segment.badge ? `${segment.label}, new activity` : segment.label
            }
            onPress={() => {
              if (selected) return;
              haptics.tap();
              onChange(segment.value);
            }}
            style={[
              styles.segment,
              selected && {
                backgroundColor: colors.background,
                borderColor: colors.border,
              },
            ]}
          >
            <Text
              variant="label"
              tone={selected ? "default" : "muted"}
              numberOfLines={1}
            >
              {segment.label}
            </Text>
            {segment.badge ? (
              <View style={[styles.dot, { backgroundColor: colors.primary }]} />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    borderRadius: radius.lg,
    padding: 2,
  },
  segment: {
    flex: 1,
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
