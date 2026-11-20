import {
  Platform,
  Text as RNText,
  type TextProps as RNTextProps,
  type TextStyle,
} from "react-native";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";

const variants = {
  display: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36 },
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 18 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  mono: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 18 },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof variants;
type Tone = "default" | "muted" | "primary" | "destructive" | "inverse";

export type TextProps = RNTextProps & { variant?: TextVariant; tone?: Tone };

export function Text({
  variant = "body",
  tone = "default",
  style,
  ...rest
}: TextProps) {
  const { colors } = useTheme();
  const color = {
    default: colors.foreground,
    muted: colors.mutedForeground,
    primary: colors.primary,
    destructive: colors.destructive,
    inverse: colors.primaryForeground,
  }[tone];
  return (
    <RNText
      // Android's default "highQuality" breaking can measure a line short and
      // clip its last word, worst with custom fonts at large text sizes.
      textBreakStrategy={Platform.OS === "android" ? "simple" : undefined}
      {...rest}
      style={[variants[variant], { color }, style]}
    />
  );
}
