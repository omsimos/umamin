import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
type Size = "sm" | "md" | "lg";

export type ButtonProps = Omit<PressableProps, "style" | "children"> & {
  title?: string;
  children?: ReactNode;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
};

const heights: Record<Size, number> = { sm: 34, md: 44, lg: 52 };

export function Button({
  title,
  children,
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
      accessibilityState={{ disabled: !!inactive, busy: loading || undefined }}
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
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? (
            <Icon name={icon} size={size === "sm" ? 16 : 18} color={p.fg} />
          ) : null}
          {title ? (
            <Text
              variant={size === "sm" ? "label" : "bodyMedium"}
              style={{ color: p.fg }}
            >
              {title}
            </Text>
          ) : null}
          {children}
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
