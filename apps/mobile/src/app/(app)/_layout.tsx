import { Stack } from "expo-router";
import { GROUP_SHEET_OPTIONS } from "@/components/groups/group-form";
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
      {/* Presentation can only be set here, not from inside the screen. */}
      <Stack.Screen
        name="compose"
        options={{
          presentation: "formSheet",
          headerShown: false,
          sheetAllowedDetents: [1],
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen name="groups/new" options={GROUP_SHEET_OPTIONS} />
      <Stack.Screen name="groups/[tag]/edit" options={GROUP_SHEET_OPTIONS} />
      <Stack.Screen
        name="image"
        options={{
          presentation: "transparentModal",
          animation: "fade",
          headerShown: false,
          contentStyle: { backgroundColor: "transparent" },
        }}
      />
    </Stack>
  );
}
