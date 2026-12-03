import { SymbolView, type SymbolViewProps } from "expo-symbols";
import {
  PixelRatio,
  Platform,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/theme/theme";

// One icon name per platform: an SF Symbol on iOS and a Material Symbol on
// Android, so each platform gets its own native glyphs.
export type IconName = Extract<SymbolViewProps["name"], { ios?: unknown }>;

export function Icon({
  name,
  size = 22,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <SymbolView
      name={name}
      // Android draws the Material Symbol as a font glyph, which grows with
      // the system font scale and then clips inside the fixed box.
      size={Platform.OS === "android" ? size / PixelRatio.getFontScale() : size}
      tintColor={color ?? colors.foreground}
      style={[{ width: size, height: size }, style]}
    />
  );
}
