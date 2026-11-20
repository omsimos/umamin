import { Stack } from "expo-router";
import { GROUP_SHEET_OPTIONS } from "@/components/groups/group-form";
import { PushProvider } from "@/providers/push";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";

// A deep link opened from a cold start lands on its screen with the tabs
// beneath it, so the back button has somewhere to go.
export const unstable_settings = { initialRouteName: "(tabs)" };

// Signed-in screens. Detail screens (a post, a profile, a thread, settings)
// live here, beside (tabs), and push over the tab bar. Their paths match the
// website's, so universal links open them directly.
export default function AppLayout() {
  const { colors } = useTheme();
  return (
    <PushProvider>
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
        {/* Presentation can only be set here, not from inside the screen.
            Composer sheets are full height so the keyboard doesn't cover a
            shorter detent, and draw their own Cancel/Share bar, since sheets
            get no native header on Android. */}
        <Stack.Screen
          name="compose"
          options={{
            presentation: "formSheet",
            headerShown: false,
            sheetAllowedDetents: [1],
            sheetGrabberVisible: true,
          }}
        />
        <Stack.Screen
          name="compose-note"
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
    </PushProvider>
  );
}
