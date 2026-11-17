import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button, Icon, IconButton, Text } from "@/components/ui";
import { usePush } from "@/providers/push";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

const DISMISS_KEY = "umamin.push-prompt-dismissed";

/**
 * One dismissible nudge to turn on push, shown only while it's off and the
 * OS can still ask. This is the moment the app asks for the permission, not
 * first launch. Settings keeps the full switch.
 */
export function PushPrompt() {
  const { colors } = useTheme();
  const { state, enable, pending } = usePush();
  // Hidden until the stored choice is read, so it never flashes.
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(DISMISS_KEY)
      .then((value) => active && setDismissed(value === "1"))
      .catch(() => active && setDismissed(false));
    return () => {
      active = false;
    };
  }, []);

  if (dismissed || state !== "off") return null;

  const dismiss = () => {
    setDismissed(true);
    void SecureStore.setItemAsync(DISMISS_KEY, "1").catch(() => {});
  };

  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.primary, backgroundColor: colors.card },
      ]}
    >
      <Icon
        name={{ ios: "bell.badge.fill", android: "notifications_active" }}
        size={22}
        color={colors.primary}
      />
      <View style={styles.text}>
        <Text variant="bodyMedium">Turn on push notifications</Text>
        <Text variant="small" tone="muted">
          Get notified about messages, replies and follows even when Umamin
          isn't open.
        </Text>
        <Button
          title="Turn on"
          size="sm"
          loading={pending}
          onPress={() => void enable()}
          style={styles.button}
        />
      </View>
      <IconButton
        icon={{ ios: "xmark", android: "close" }}
        accessibilityLabel="Dismiss"
        size={32}
        color={colors.mutedForeground}
        onPress={dismiss}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  text: { flex: 1, gap: space.xs },
  button: { alignSelf: "flex-start", marginTop: space.xs },
});
