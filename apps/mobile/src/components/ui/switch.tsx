import {
  Platform,
  Switch as RNSwitch,
  type SwitchProps as RNSwitchProps,
} from "react-native";
import { useTheme } from "@/theme/theme";

export type SwitchProps = Omit<RNSwitchProps, "trackColor" | "thumbColor">;

/**
 * The system switch in the brand color, used by every toggle so they all
 * match. Android tints the thumb with the system accent unless told
 * otherwise, which clashed with the pink track, and its muted off track all
 * but vanished on a card. iOS keeps its own white thumb.
 */
export function Switch({ value, ...rest }: SwitchProps) {
  const { colors } = useTheme();
  return (
    <RNSwitch
      {...rest}
      value={value}
      trackColor={{ true: colors.primary }}
      thumbColor={
        Platform.OS === "android"
          ? value
            ? "#ffffff"
            : colors.mutedForeground
          : undefined
      }
    />
  );
}
