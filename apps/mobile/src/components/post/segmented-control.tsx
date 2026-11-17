import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/** A two- or three-way switch, like the system segmented control. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
}) {
  const { colors, scheme } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.track, { backgroundColor: colors.muted }]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return;
              haptics.tap();
              onChange(option.value);
            }}
            style={[
              styles.segment,
              selected && {
                backgroundColor:
                  scheme === "dark" ? colors.card : colors.background,
                borderColor: colors.border,
              },
            ]}
          >
            <Text
              variant="label"
              tone={selected ? "default" : "muted"}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: 2,
    borderRadius: radius.lg,
    gap: 2,
  },
  segment: {
    flex: 1,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
});
