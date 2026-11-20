// Per-weight subpaths: the package index bundles every weight and italic.
import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono/400Regular";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import {
  DarkTheme,
  DefaultTheme,
  router,
  Stack,
  ThemeProvider as NavigationThemeProvider,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { OfflineBanner } from "@/components/offline-banner";
import { ToastProvider } from "@/components/ui";
import { takePendingLink } from "@/lib/pending-link";
import { queryClient, wireQueryLifecycle } from "@/lib/query-client";
import { AuthProvider, useAuth } from "@/providers/auth";
import { ThemeProvider, useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    GeistMono_400Regular,
    [fonts.display]: require("../../assets/fonts/ArchivoExpanded-ExtraBold.ttf"),
    [fonts.wordmark]: require("../../assets/fonts/ArchivoExpanded-Bold.ttf"),
    [fonts.note]: require("../../assets/fonts/ArchivoExpanded-Regular.ttf"),
  });

  useEffect(() => wireQueryLifecycle(), []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <ThemeProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <ToastProvider>
                <RootNavigator fontsLoaded={fontsLoaded} />
              </ToastProvider>
            </AuthProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { status } = useAuth();
  const { scheme, colors } = useTheme();
  const ready = fontsLoaded && status !== "loading";

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // Open a link that was tapped while signed out (see +native-intent), once
  // the signed-in stack has mounted.
  useEffect(() => {
    if (!ready || status !== "signedIn") return;
    const route = takePendingLink();
    if (!route) return;
    const frame = requestAnimationFrame(() => router.push(route as never));
    return () => cancelAnimationFrame(frame);
  }, [ready, status]);

  if (!ready) return null;

  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.background,
      text: colors.foreground,
      border: colors.border,
      notification: colors.primary,
    },
  };

  return (
    <NavigationThemeProvider value={navTheme}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerTitleStyle: { fontFamily: fonts.semibold },
          headerLargeTitleStyle: { fontFamily: fonts.bold },
          headerBackButtonDisplayMode: "minimal",
          // Without a background, iOS 26 draws a see-through glass header
          // and the send page's content slides under it. The other stacks
          // set the same color.
          headerStyle: { backgroundColor: colors.background },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={status === "signedIn"}>
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={status === "signedOut"}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        {/* The anonymous send page works signed in or out, like the website. */}
        <Stack.Screen name="to/[username]" options={{ title: "" }} />
      </Stack>
      <OfflineBanner />
    </NavigationThemeProvider>
  );
}
