import {
  Box,
  Button as FilledButton,
  type ButtonColors,
  type ButtonContentPadding,
  CircularProgressIndicator,
  FilledTonalButton,
  Host,
  IconButton as ComposeIconButton,
  OutlinedButton,
  RNHostView,
  Row,
  Spacer,
  Text,
  TextButton,
} from "@expo/ui/jetpack-compose";
import {
  alpha,
  defaultMinSize,
  fillMaxWidth,
  semantics,
  size as sizeOf,
  testID as testTag,
  width,
} from "@expo/ui/jetpack-compose/modifiers";
import {
  processColor,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";
import { Icon, type IconName } from "./icon";
import {
  type ButtonProps,
  fillsRow,
  heights,
  type Variant,
} from "./pressable-button";

export type { ButtonProps } from "./pressable-button";

const kinds = {
  primary: FilledButton,
  secondary: FilledTonalButton,
  outline: OutlinedButton,
  ghost: TextButton,
  destructive: FilledButton,
} as const;

const padding: Record<"sm" | "md" | "lg", ButtonContentPadding> = {
  sm: { start: 12, end: 12, top: 4, bottom: 4 },
  md: { start: 20, end: 20, top: 8, bottom: 8 },
  lg: { start: 24, end: 24, top: 8, bottom: 8 },
};

/**
 * Material 3 buttons from Jetpack Compose. Every color is set, because
 * Material would otherwise take them from the wallpaper or its purple
 * baseline. Primary is a filled pink button, secondary a filled tonal one in
 * the neutral secondary color, outline an outlined button, ghost a text
 * button and destructive a filled red one.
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
  testID,
}: ButtonProps) {
  const { colors, scheme } = useTheme();
  const palette: Record<Variant, { bg: string; fg: string }> = {
    primary: { bg: colors.primary, fg: colors.primaryForeground },
    secondary: { bg: colors.secondary, fg: colors.secondaryForeground },
    outline: { bg: "transparent", fg: colors.foreground },
    ghost: { bg: "transparent", fg: colors.foreground },
    destructive: { bg: colors.destructive, fg: "#ffffff" },
  };
  const { bg, fg } = palette[variant];
  const inactive = !!(disabled || loading);
  const fill = fillsRow(fullWidth, style);
  // Material greys out a disabled button. This keeps the variant's colors
  // and fades the whole button instead, like the rest of the app.
  const buttonColors: ButtonColors = {
    containerColor: bg,
    contentColor: fg,
    disabledContainerColor: bg,
    disabledContentColor: fg,
  };
  const Kind = kinds[variant];
  const iconSize = size === "sm" ? 16 : 18;

  return (
    <Host
      // matchContents is read once on mount.
      key={fill ? "fill" : "hug"}
      matchContents={fill ? { vertical: true } : true}
      colorScheme={scheme}
      seedColor={colors.primary}
      // The outlined button's border is one of these roles, depending on the
      // Material version.
      colorOverrides={{
        outline: rgbaHex(colors.border),
        outlineVariant: rgbaHex(colors.border),
      }}
      style={[fullWidth && styles.fill, style]}
    >
      <Kind
        onClick={inactive ? undefined : onPress}
        enabled={!inactive}
        colors={buttonColors}
        contentPadding={padding[size]}
        modifiers={[
          // A floor, not a fixed height, so a large font size grows it.
          defaultMinSize({ minHeight: heights[size] }),
          ...(fill ? [fillMaxWidth()] : []),
          ...(inactive ? [alpha(0.5)] : []),
          ...(testID ? [testTag(testID)] : []),
          // Compose has no hint, so it follows the label the way React
          // Native reads one on Android. Without a hint, TalkBack reads the
          // label text, which stays in place while loading.
          ...(accessibilityHint
            ? [
                semantics({
                  contentDescription: `${title}, ${accessibilityHint}`,
                }),
              ]
            : []),
        ]}
      >
        <Box contentAlignment="center">
          {/* Hidden, not removed, while loading, so the width holds. */}
          <Row
            verticalAlignment="center"
            // Always a list: clearing `modifiers` back to undefined fails to
            // convert on the native side.
            modifiers={[alpha(loading ? 0 : 1)]}
          >
            {icon ? (
              <>
                <RNHostView matchContents>
                  <Icon name={icon} size={iconSize} color={fg} />
                </RNHostView>
                <Spacer modifiers={[width(8)]} />
              </>
            ) : null}
            <Text
              color={fg}
              maxLines={1}
              overflow="ellipsis"
              style={{
                fontFamily: fonts.medium,
                fontSize: size === "sm" ? 14 : 16,
              }}
            >
              {title}
            </Text>
          </Row>
          {loading ? (
            <CircularProgressIndicator
              color={fg}
              trackColor="transparent"
              strokeWidth={2}
              modifiers={[sizeOf(iconSize, iconSize)]}
            />
          ) : null}
        </Box>
      </Kind>
    </Host>
  );
}

/**
 * A Material 3 icon button: the round ripple and 48dp touch target are
 * Compose's, and the glyph is the app's Material Symbol, hosted inside it.
 * Always pass an accessibilityLabel.
 */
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
  const { colors, scheme } = useTheme();
  const tint = color ?? colors.foreground;
  return (
    <Host matchContents colorScheme={scheme} style={style}>
      <ComposeIconButton
        onClick={disabled ? undefined : onPress}
        enabled={!disabled}
        colors={{
          containerColor: "transparent",
          contentColor: tint,
          disabledContainerColor: "transparent",
          disabledContentColor: tint,
        }}
        modifiers={[
          sizeOf(size, size),
          alpha(disabled ? 0.4 : 1),
          semantics({ contentDescription: accessibilityLabel }),
        ]}
      >
        <RNHostView matchContents>
          <Icon name={icon} size={Math.round(size * 0.5)} color={tint} />
        </RNHostView>
      </ComposeIconButton>
    </Host>
  );
}

/** `#RRGGBBAA`, the only form Compose color overrides take. */
function rgbaHex(color: string): `#${string}` {
  // processColor gives 0xAARRGGBB for any CSS color, rgba() included.
  const argb = (processColor(color) as number) >>> 0;
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex((argb >> 16) & 255)}${hex((argb >> 8) & 255)}${hex(argb & 255)}${hex(argb >>> 24)}`;
}

const styles = StyleSheet.create({
  fill: { alignSelf: "stretch" },
});
