import * as AppleAuthentication from "expo-apple-authentication";
import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { OrDivider } from "@/components/auth/form-screen";
import { Button } from "@/components/ui";
import type { NativeAuthIntent, SocialProvider } from "@/lib/native-auth";
import {
  appleSignInAvailable,
  continueWithApple,
  continueWithGoogle,
  googleSignInAvailable,
  type SocialAuthResult,
} from "@/lib/social-auth";
import { useAuth } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

export function useAppleAvailable() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    void appleSignInAvailable().then((ok) => {
      if (alive) setAvailable(ok);
    });
    return () => {
      alive = false;
    };
  }, []);
  return available;
}

/**
 * Runs Google or Apple sign-in for the welcome, login and register screens.
 * A provider account with no Umamin profile behind it gets an offer to create
 * one, like the website's "No account found" notice with its sign-up link.
 */
export function useSocialSignIn() {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState<SocialProvider | null>(null);

  const run = useCallback(
    async function run(
      provider: SocialProvider,
      intent: Exclude<NativeAuthIntent, "link">,
    ): Promise<void> {
      if (busy) return;
      setBusy(provider);
      let result: SocialAuthResult;
      try {
        result =
          provider === "google"
            ? await continueWithGoogle(intent)
            : await continueWithApple(intent);
      } finally {
        setBusy(null);
      }

      if (result.status === "signedIn") {
        await signIn(result.session);
        return;
      }
      if (result.status !== "error") return;

      const { failure } = result;
      if (failure.code === "no_account" && intent === "login") {
        Alert.alert("No account found", failure.message, [
          { text: "Cancel", style: "cancel" },
          {
            text: "Create account",
            onPress: () => void run(provider, "register"),
          },
        ]);
        return;
      }
      Alert.alert(
        failure.suspended ? "Account suspended" : "Couldn't sign in",
        failure.message,
      );
    },
    [busy, signIn],
  );

  return { run, busy };
}

export function SocialButtons({
  intent,
  disabled,
  divider,
}: {
  intent: "login" | "register";
  disabled?: boolean;
  /** Puts an "or" line above the buttons, only when a button shows. */
  divider?: boolean;
}) {
  const { scheme } = useTheme();
  const apple = useAppleAvailable();
  const { run, busy } = useSocialSignIn();

  if (!apple && !googleSignInAvailable) return null;

  return (
    <View style={styles.stack}>
      {divider ? <OrDivider /> : null}
      {apple ? (
        <View
          pointerEvents={disabled || busy ? "none" : "auto"}
          style={{ opacity: disabled || busy ? 0.5 : 1 }}
        >
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={
              intent === "register"
                ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP
                : AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
            }
            buttonStyle={
              scheme === "dark"
                ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={radius.lg}
            style={styles.apple}
            onPress={() => void run("apple", intent)}
          />
        </View>
      ) : null}
      {googleSignInAvailable ? (
        <Button
          title="Continue with Google"
          variant="outline"
          size="lg"
          fullWidth
          loading={busy === "google"}
          disabled={disabled || !!busy}
          onPress={() => void run("google", intent)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.md },
  apple: { height: 52, width: "100%" },
});
