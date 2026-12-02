import { Stack } from "expo-router";
import { largeTitleHeaderStyle } from "@/theme/header";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";

export default function NotificationsTabLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerLargeTitle: true,
        headerTitleStyle: { fontFamily: fonts.semibold },
        headerLargeTitleStyle: { fontFamily: fonts.bold },
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerStyle: largeTitleHeaderStyle(colors.background),
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: "Activity" }} />
    </Stack>
  );
}
