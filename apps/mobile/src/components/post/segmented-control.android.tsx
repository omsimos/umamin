import { Host } from "@expo/ui";
import {
  Badge,
  Row,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
  Spacer,
  Text,
} from "@expo/ui/jetpack-compose";
import {
  fillMaxWidth,
  semantics,
  width,
} from "@expo/ui/jetpack-compose/modifiers";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";
import type { SegmentedControlProps } from "./segmented-control";

/**
 * Material 3 segmented buttons from Jetpack Compose. Every color is set,
 * because Material would otherwise take them from the wallpaper or its purple
 * baseline. The selected segment is a pink tint, the brand version of
 * Material's tonal selection.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const { colors, scheme } = useTheme();
  const buttonColors = {
    activeContainerColor: `${colors.primary}33`,
    activeContentColor: colors.foreground,
    activeBorderColor: colors.primary,
    inactiveContainerColor: "transparent",
    inactiveContentColor: colors.mutedForeground,
    inactiveBorderColor: colors.border,
  };
  return (
    <Host
      matchContents={{ vertical: true }}
      colorScheme={scheme}
      seedColor={colors.primary}
    >
      <SingleChoiceSegmentedButtonRow
        modifiers={[
          fillMaxWidth(),
          semantics({ contentDescription: accessibilityLabel }),
        ]}
      >
        {options.map((option) => (
          <SegmentedButton
            key={option.value}
            selected={option.value === value}
            colors={buttonColors}
            modifiers={
              option.badge
                ? [
                    semantics({
                      contentDescription: `${option.label}, new activity`,
                    }),
                  ]
                : undefined
            }
            onClick={() => {
              if (option.value === value) return;
              haptics.tap();
              onChange(option.value);
            }}
          >
            <SegmentedButton.Label>
              <Row verticalAlignment="center">
                <Text
                  maxLines={1}
                  overflow="ellipsis"
                  style={{ fontFamily: fonts.medium, fontSize: 14 }}
                >
                  {option.label}
                </Text>
                {option.badge ? (
                  <>
                    <Spacer modifiers={[width(6)]} />
                    <Badge containerColor={colors.primary} />
                  </>
                ) : null}
              </Row>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>
    </Host>
  );
}
