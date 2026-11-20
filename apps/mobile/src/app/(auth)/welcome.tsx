import { Image } from "expo-image";
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SocialButtons } from "@/components/auth/social-buttons";
import { Button, Text } from "@/components/ui";
import { openSitePage } from "@/lib/links";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

// The app icon, tile and all, where the website's landing navbar puts it.
const appIcon = require("../../../assets/icon.png");

export default function WelcomeScreen() {
  const { colors } = useTheme();

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        contentInsetAdjustmentBehavior="never"
        bounces={false}
      >
        <Image
          source={appIcon}
          style={[styles.icon, { borderColor: colors.border }]}
          accessible={false}
        />
        <View style={styles.hero}>
          <Text
            accessibilityRole="header"
            style={[styles.wordmark, { color: colors.foreground }]}
            maxFontSizeMultiplier={1.3}
          >
            umamin
          </Text>
          {/* The website's landing headline. */}
          <Text variant="title" style={styles.pitch}>
            Say what you{" "}
            <Text variant="title" tone="primary" style={styles.pitch}>
              actually
            </Text>{" "}
            think.
          </Text>
        </View>

        <View style={styles.actions}>
          <SocialButtons intent="login" />
          <Button
            title="Create account"
            size="lg"
            fullWidth
            onPress={() => router.push("/register")}
          />
          <Button
            title="Log in"
            variant="secondary"
            size="lg"
            fullWidth
            onPress={() => router.push("/login")}
          />

          <View style={styles.legal}>
            <Text variant="caption" tone="muted" style={styles.center}>
              By continuing, you agree to the{" "}
              <Text
                variant="caption"
                style={styles.link}
                accessibilityRole="link"
                onPress={() => openSitePage("/terms")}
              >
                Terms
              </Text>{" "}
              and the{" "}
              <Text
                variant="caption"
                style={styles.link}
                accessibilityRole="link"
                onPress={() => openSitePage("/privacy")}
              >
                Privacy policy
              </Text>
              .
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.lg,
    gap: space.xxl,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
  },
  hero: { flex: 1, justifyContent: "center", gap: space.sm },
  // The website's wordmark: bold Archivo, tracking-tighter (-0.05em).
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: 64,
    lineHeight: 72,
    letterSpacing: -3.2,
  },
  pitch: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32 },
  actions: { gap: space.md },
  legal: { paddingTop: space.sm },
  center: { textAlign: "center" },
  link: { textDecorationLine: "underline" },
});
