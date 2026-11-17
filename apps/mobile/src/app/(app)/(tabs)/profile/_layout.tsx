import { Stack } from "expo-router";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";

export default function ProfileTabLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerTitleStyle: { fontFamily: fonts.semibold },
        headerLargeTitleStyle: { fontFamily: fonts.bold },
        headerBackButtonDisplayMode: "minimal",
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      {/* No large title: the banner is the top of this screen. */}
      <Stack.Screen name="index" options={{ title: "Profile" }} />
      <Stack.Screen
        name="share-card"
        options={{ presentation: "modal", title: "Your profile card" }}
      />
    </Stack>
  );
}
