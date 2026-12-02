import {
  Switch as RNSwitch,
  type SwitchProps as RNSwitchProps,
} from "react-native";
import { useTheme } from "@/theme/theme";

export type SwitchProps = Omit<RNSwitchProps, "trackColor" | "thumbColor">;

/**
 * The system switch in the brand color, used by every toggle so they all
 * match. On iOS this is UISwitch with a pink track; Android uses the Material
 * 3 switch from Jetpack Compose in switch.android.tsx.
 */
export function Switch(props: SwitchProps) {
  const { colors } = useTheme();
  return <RNSwitch {...props} trackColor={{ true: colors.primary }} />;
}
