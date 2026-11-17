import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CurrentUserResponse } from "@umamin/contracts/types";
import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { Linking, ScrollView, StyleSheet, Switch, View } from "react-native";
import { Button, Icon, type IconName, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import type { PushState } from "@/lib/push-state";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { usePush } from "@/providers/push";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

// The website's copy (push-notification-toggle.tsx), with the app's own
// reasons it can't be switched on.
const PUSH_COPY: Record<PushState, string> = {
  loading: "Checking notification status.",
  unsupported: "Push notifications need a physical device.",
  denied:
    "Notifications are off for Umamin in your device settings. Turn them on there first.",
  off: "Get notified about replies, follows, messages, group activity and your streak.",
  on: "Get notified about replies, follows, messages, group activity and your streak.",
};

export default function NotificationSettingsScreen() {
  const push = usePush();
  const actionable = push.state === "on" || push.state === "off";

  return (
    <>
      <Stack.Screen options={{ title: "Notifications" }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
      >
        <SettingRow
          icon={{ ios: "bell.fill", android: "notifications" }}
          title="Push notifications"
          body={PUSH_COPY[push.state]}
          warn={push.state === "denied"}
          value={push.state === "on"}
          disabled={!actionable || push.pending}
          onChange={(next) => void (next ? push.enable() : push.disable())}
        >
          {push.state === "denied" ? (
            <Button
              title="Open Settings"
              variant="outline"
              size="sm"
              onPress={() => void Linking.openSettings()}
              style={styles.inlineButton}
            />
          ) : null}
        </SettingRow>
        {push.state === "on" ? <StreakReminders /> : null}
        <Text variant="caption" tone="muted" style={styles.footnote}>
          This switch covers this device. Signing out also stops pushes here.
        </Text>
      </ScrollView>
    </>
  );
}

// Streak reminders turn off on their own while push stays on.
function StreakReminders() {
  const { user } = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const enabled = !(user?.streakPushOff ?? false);

  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const res = await callAction<{ streakPushOff: boolean }>(
        "setStreakPushAction",
        { enabled: next },
      );
      const error = actionError(res);
      if (error) throw new Error(error);
      return "streakPushOff" in res ? res.streakPushOff : !next;
    },
    onSuccess: (streakPushOff) => {
      queryClient.setQueryData<CurrentUserResponse>(qk.me, (current) =>
        current?.user
          ? { ...current, user: { ...current.user, streakPushOff } }
          : current,
      );
      toast.show(
        streakPushOff
          ? "Streak reminders are off."
          : "Streak reminders are on.",
        "success",
      );
    },
    onError: (err) =>
      toast.show(err.message || "Couldn't update this setting.", "error"),
  });

  return (
    <SettingRow
      icon={{ ios: "bolt.fill", android: "bolt" }}
      title="Streak reminders"
      body="A reminder at 8pm when your streak ends at midnight, and the next morning when you can restore it."
      value={mutation.isPending ? !!mutation.variables : enabled}
      disabled={mutation.isPending || !user}
      onChange={(next) => mutation.mutate(next)}
    />
  );
}

function SettingRow({
  icon,
  title,
  body,
  warn,
  value,
  disabled,
  onChange,
  children,
}: {
  icon: IconName;
  title: string;
  body: string;
  warn?: boolean;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.row,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <Icon name={icon} size={22} color={colors.foreground} />
      <View style={styles.text}>
        <Text variant="bodyMedium">{title}</Text>
        <Text variant="small" tone={warn ? "destructive" : "muted"}>
          {body}
        </Text>
        {children}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.muted }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.md },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: space.xs },
  inlineButton: { alignSelf: "flex-start", marginTop: space.xs },
  footnote: { paddingHorizontal: space.xs },
});
