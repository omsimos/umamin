import { Stack } from "expo-router";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";

// Signed-in screens. Detail screens (a post, a profile, a thread, settings)
// live here, beside (tabs), and push over the tab bar. Their paths match the
// website's, so universal links open them directly.
export default function AppLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerTitleStyle: { fontFamily: fonts.semibold },
        headerBackButtonDisplayMode: "minimal",
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    </Stack>
  );
}
