import {
  type AccessibilityState,
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";

export type Variant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive";
export type Size = "sm" | "md" | "lg";

/**
 * Shared by every platform's Button. Only what the native buttons in
 * button.android.tsx and button.ios.tsx can render: a text label with an
 * optional icon, and a `style` for layout (flex, alignSelf, margins).
 */
export type ButtonProps = {
  title: string;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Fills the row. A `style` with `flex` or `alignSelf: "stretch"` does too. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  testID?: string;
};

export const heights: Record<Size, number> = { sm: 34, md: 44, lg: 52 };

/**
 * Whether the button should take the width its parent gives it rather than
 * hug its label. A native button sizes itself to its label, so a `flex: 1`
 * in a row has to reach the native view as "fill".
 */
export function fillsRow(
  fullWidth: boolean | undefined,
  style: ButtonProps["style"],
) {
  if (fullWidth) return true;
  const flat = StyleSheet.flatten(style);
  return (
    (typeof flat?.flex === "number" && flat.flex > 0) ||
    flat?.alignSelf === "stretch" ||
    flat?.width !== undefined
  );
}

/**
 * The Pressable-drawn button, used where no native button exists (web, tests).
 * Android and iOS render the system buttons in button.android.tsx and
 * button.ios.tsx.
 */
export function Button({
  title,
  variant = "primary",
  size = "md",
  icon,
  loading,
  disabled,
  fullWidth,
  style,
  onPress,
  ...rest
}: ButtonProps) {
  const { colors } = useTheme();
  const palette: Record<Variant, { bg: string; fg: string; border?: string }> =
    {
      primary: { bg: colors.primary, fg: colors.primaryForeground },
      secondary: { bg: colors.secondary, fg: colors.secondaryForeground },
      outline: {
        bg: "transparent",
        fg: colors.foreground,
        border: colors.border,
      },
      ghost: { bg: "transparent", fg: colors.foreground },
      destructive: { bg: colors.destructive, fg: "#ffffff" },
    };
  const p = palette[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      // The spinner replaces the title while loading, so keep it as the label.
      accessibilityLabel={title}
      {...rest}
      accessibilityState={{
        ...rest.accessibilityState,
        disabled: !!inactive,
        busy: loading || undefined,
      }}
      disabled={inactive}
      // The small size is 34pt tall; this makes its touch target 44pt.
      hitSlop={size === "sm" ? 5 : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          // A floor, not a fixed height, so a label at a large text size
          // grows the button instead of clipping.
          minHeight: heights[size],
          paddingVertical: space.xs,
          paddingHorizontal: size === "sm" ? space.md : space.lg,
          backgroundColor: p.bg,
          borderColor: p.border ?? "transparent",
          opacity: inactive ? 0.5 : pressed ? 0.8 : 1,
          alignSelf: fullWidth ? "stretch" : "auto",
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? (
            <Icon name={icon} size={size === "sm" ? 16 : 18} color={p.fg} />
          ) : null}
          <Text
            variant={size === "sm" ? "label" : "bodyMedium"}
            style={{ color: p.fg }}
          >
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** A round, icon-only button. Always pass an accessibilityLabel. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  size = 40,
  color,
  disabled,
  style,
}: {
  icon: IconName;
  accessibilityLabel: string;
  onPress?: () => void;
  size?: number;
  color?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2 },
        styles.icon,
        { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
        style,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  icon: { alignItems: "center", justifyContent: "center" },
});
