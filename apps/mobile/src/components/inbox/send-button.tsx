import { ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { Icon } from "@/components/ui";
import { useTheme } from "@/theme/theme";

/** The round send button beside a message composer. */
export function SendButton({
  onPress,
  disabled,
  pending,
}: {
  onPress: () => void;
  disabled?: boolean;
  pending?: boolean;
}) {
  const { colors } = useTheme();
  const inactive = disabled || pending;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Send"
      accessibilityState={{ disabled: !!inactive, busy: !!pending }}
      disabled={inactive}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: colors.primary,
          opacity: inactive && !pending ? 0.4 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {pending ? (
        <ActivityIndicator color={colors.primaryForeground} />
      ) : (
        <Icon
          name={{ ios: "arrow.up", android: "arrow_upward" }}
          size={20}
          color={colors.primaryForeground}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
