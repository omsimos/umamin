import { Stack } from "expo-router";
import { ListRow, ListScreen, ListSection } from "@/components/settings/list";
import { Icon } from "@/components/ui";
import { setAppearancePref, useAppearancePref } from "@/lib/appearance";
import { APPEARANCE_OPTIONS } from "@/lib/appearance-pref";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";

export default function AppearanceScreen() {
  const pref = useAppearancePref();
  const { colors } = useTheme();

  return (
    <>
      <Stack.Screen options={{ title: "Appearance" }} />
      <ListScreen>
        <ListSection footer="System matches your phone's light or dark mode.">
          {APPEARANCE_OPTIONS.map((option) => {
            const selected = option.value === pref;
            return (
              <ListRow
                key={option.value}
                label={option.label}
                accessibilityLabel={`${option.label}${selected ? ", selected" : ""}`}
                onPress={() => {
                  haptics.tap();
                  setAppearancePref(option.value);
                }}
                accessory={
                  selected ? (
                    <Icon
                      name={{ ios: "checkmark", android: "check" }}
                      size={18}
                      color={colors.primary}
                    />
                  ) : (
                    "none"
                  )
                }
              />
            );
          })}
        </ListSection>
      </ListScreen>
    </>
  );
}
