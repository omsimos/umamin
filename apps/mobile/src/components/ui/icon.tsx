import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { StyleProp, ViewStyle } from "react-native";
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
      size={size}
      tintColor={color ?? colors.foreground}
      style={[{ width: size, height: size }, style]}
    />
  );
}
