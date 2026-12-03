import {
  Button as SwiftButton,
  HStack,
  Host,
  Image,
  ProgressView,
  Text,
  ZStack,
} from "@expo/ui/swift-ui";
import {
  accessibilityAddTraits,
  accessibilityHint as hint,
  buttonStyle,
  controlSize,
  disabled as disabledModifier,
  frame,
  opacity,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { StyleSheet } from "react-native";
import { useTheme } from "@/theme/theme";
import {
  type ButtonProps,
  fillsRow,
  type Size,
  type Variant,
} from "./pressable-button";

export type { ButtonProps } from "./pressable-button";
// Icon-only buttons stay Pressable with SF Symbols on iOS for now. A SwiftUI
// one means a Host per icon in recycled list rows and native headers, which
// needs checking on a device before it ships. Android's is native.
export { IconButton } from "./pressable-button";

const styleOf = {
  primary: "borderedProminent",
  secondary: "bordered",
  outline: "bordered",
  ghost: "borderless",
  destructive: "borderedProminent",
} as const satisfies Record<Variant, string>;

const controlSizes = {
  sm: "small",
  md: "regular",
  lg: "large",
} as const satisfies Record<Size, string>;

/**
 * The SwiftUI system button. Primary is bordered prominent in the brand
 * color, secondary bordered in the brand color, outline bordered in the
 * neutral foreground, ghost borderless and destructive bordered prominent
 * with the destructive role.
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
  accessibilityHint,
  accessibilityState,
  testID,
}: ButtonProps) {
  const { colors, scheme } = useTheme();
  const inactive = !!(disabled || loading);
  const fill = fillsRow(fullWidth, style);
  const tintColor =
    variant === "destructive"
      ? colors.destructive
      : variant === "outline"
        ? colors.foreground
        : colors.primary;
  const prominent = styleOf[variant] === "borderedProminent";

  return (
    <Host
      // matchContents is read once on mount.
      key={fill ? "fill" : "hug"}
      matchContents={fill ? { vertical: true } : true}
      colorScheme={scheme}
      style={[fullWidth && styles.fill, style]}
      testID={testID}
    >
      <SwiftButton
        role={variant === "destructive" ? "destructive" : undefined}
        onPress={inactive ? undefined : onPress}
        modifiers={[
          buttonStyle(styleOf[variant]),
          controlSize(controlSizes[size]),
          tint(tintColor),
          disabledModifier(inactive),
          ...(accessibilityHint ? [hint(accessibilityHint)] : []),
          ...(accessibilityState?.selected
            ? [accessibilityAddTraits(["isSelected"])]
            : []),
        ]}
      >
        {/* The label stays, hidden, under the spinner so the width holds. */}
        <ZStack modifiers={fill ? [frame({ maxWidth: Infinity })] : undefined}>
          <HStack spacing={6} modifiers={[opacity(loading ? 0 : 1)]}>
            {icon?.ios ? <Image systemName={icon.ios} /> : null}
            <Text>{title}</Text>
          </HStack>
          {loading ? (
            <ProgressView
              modifiers={
                prominent ? [tint(colors.primaryForeground)] : undefined
              }
            />
          ) : null}
        </ZStack>
      </SwiftButton>
    </Host>
  );
}

const styles = StyleSheet.create({
  fill: { alignSelf: "stretch" },
});
