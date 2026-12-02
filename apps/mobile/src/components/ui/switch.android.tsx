import { Host } from "@expo/ui";
import { Switch as ComposeSwitch } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";
import { useTheme } from "@/theme/theme";
import type { SwitchProps } from "./switch";

export type { SwitchProps } from "./switch";

/**
 * The Material 3 switch from Jetpack Compose in the brand colors. Material
 * colors an untinted switch from the wallpaper or a purple baseline, so every
 * color is set here, and `seedColor` covers the disabled states left unset.
 */
export function Switch({
  value,
  onValueChange,
  disabled,
  accessibilityLabel,
  style,
  testID,
}: SwitchProps) {
  const { colors, scheme } = useTheme();
  return (
    <Host
      matchContents
      colorScheme={scheme}
      seedColor={colors.primary}
      style={style}
      testID={testID}
    >
      <ComposeSwitch
        value={value ?? false}
        enabled={!disabled}
        onCheckedChange={(next) => void onValueChange?.(next)}
        colors={{
          checkedTrackColor: colors.primary,
          checkedBorderColor: colors.primary,
          checkedThumbColor: colors.primaryForeground,
          checkedIconColor: colors.primary,
          uncheckedTrackColor: colors.muted,
          uncheckedBorderColor: colors.mutedForeground,
          uncheckedThumbColor: colors.mutedForeground,
        }}
        modifiers={
          accessibilityLabel
            ? [semantics({ contentDescription: accessibilityLabel })]
            : undefined
        }
      />
    </Host>
  );
}
