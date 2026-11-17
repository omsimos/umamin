import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  activeStreak,
  isStreakAtRisk,
  restorableStreak,
  restoresLeft,
  STREAK_MIN_DISPLAY,
  STREAK_RESTORES_PER_MONTH,
  type StreakRestore,
  type StreakUpdate,
  streakTier,
  streakToast,
  toStreakDay,
} from "@umamin/contracts/streak";
import type { CurrentUserResponse } from "@umamin/contracts/types";
import { useCallback } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { Icon, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, space, streakColors } from "@/theme/tokens";

type ToastApi = ReturnType<typeof useToast>;

/**
 * Brings back yesterday's broken streak (restoreStreakAction, 3 a month) and
 * refreshes /api/me so every bolt updates. A plain function so the offer
 * after a save still works once the composer has closed.
 */
async function restoreStreakNow(queryClient: QueryClient, toast: ToastApi) {
  const res = await callAction<{ streakRestore: StreakRestore }>(
    "restoreStreakAction",
  );
  const error = actionError(res);
  if (error || !("streakRestore" in res)) {
    haptics.error();
    toast.show(error ?? "Couldn't restore your streak.", "error");
    return;
  }
  const restored = res.streakRestore;
  queryClient.setQueryData<CurrentUserResponse>(qk.me, (me) =>
    me?.user ? { ...me, user: { ...me.user, ...restored } } : me,
  );
  void queryClient.invalidateQueries({ queryKey: qk.me });
  haptics.success();
  toast.show(
    `${restored.streak}-day streak restored. See you tomorrow.`,
    "success",
  );
}

function Bolt({ streak }: { streak: number }) {
  return (
    <Icon
      name={{ ios: "bolt.fill", android: "bolt" }}
      size={14}
      color={streakColors[streakTier(streak)]}
    />
  );
}

/**
 * The streak line in the post and note composers, worded like the website's
 * StreakReminder: a restore offer the day after a missed day, a reminder on
 * the streak's last day, then a quiet count once today is counted.
 */
export function StreakComposerStatus({
  anonymousNote = false,
}: {
  // The note composer's anonymous switch is on, so this save won't count.
  anonymousNote?: boolean;
} = {}) {
  const { colors } = useTheme();
  const { user } = useMe();
  const queryClient = useQueryClient();
  const toast = useToast();
  const restore = useMutation({
    mutationFn: () => restoreStreakNow(queryClient, toast),
  });

  if (!user) return null;
  const today = toStreakDay();

  const restorable = restorableStreak(user, today);
  if (restorable > 0) {
    const left = restoresLeft(user);
    return (
      <View style={styles.row}>
        <Bolt streak={restorable} />
        <Text variant="caption" tone="muted" style={styles.flex}>
          {left > 0
            ? `${restorable}-day streak ended yesterday.`
            : `${restorable}-day streak ended yesterday. No restores left this month.`}
        </Text>
        {left > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Restore streak, ${left} of ${STREAK_RESTORES_PER_MONTH} left this month`}
            accessibilityState={{ busy: restore.isPending }}
            disabled={restore.isPending}
            hitSlop={10}
            onPress={() => restore.mutate()}
            style={({ pressed }) => ({
              opacity: pressed || restore.isPending ? 0.5 : 1,
            })}
          >
            <Text
              variant="caption"
              style={{ color: colors.primary, fontFamily: fonts.semibold }}
            >
              Restore · {left} left
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const streak = activeStreak(user, today);
  if (!streak) return null;

  let text: string;
  if (isStreakAtRisk(user, today)) {
    text = anonymousNote
      ? `Anonymous notes don't count toward your ${streak}-day streak.`
      : `${streak}-day streak. Post or share a note today to keep it going.`;
  } else if (streak >= STREAK_MIN_DISPLAY) {
    text = `${streak}-day streak. See you tomorrow.`;
  } else {
    return null;
  }

  return (
    <View style={styles.row}>
      <Bolt streak={streak} />
      <Text variant="caption" tone="muted" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

/**
 * Shows a save's success toast with the streak count and tier milestone
 * (streakToast from contracts), and refreshes /api/me so every bolt updates.
 * Call it with the `streakUpdate` a post or note save returns. When the save
 * reset a streak that broke yesterday, it offers the restore, like the
 * website's toast action.
 */
export function useStreakToast() {
  const toast = useToast();
  const queryClient = useQueryClient();
  return useCallback(
    (message: string, update?: StreakUpdate | null) => {
      const broken = update?.streakBroken ?? 0;
      const me = queryClient.getQueryData<CurrentUserResponse>(qk.me)?.user;
      if (update) void queryClient.invalidateQueries({ queryKey: qk.me });

      if (!me || broken < STREAK_MIN_DISPLAY) {
        toast.show(streakToast(message, update), "success");
        return;
      }
      toast.show(message, "success");
      if (restoresLeft(me) === 0) {
        Alert.alert(
          `Your ${broken}-day streak ended yesterday`,
          `You've used all ${STREAK_RESTORES_PER_MONTH} restores this month.`,
        );
        return;
      }
      Alert.alert(
        `Your ${broken}-day streak ended yesterday`,
        `Restore it to keep counting from ${broken} days. You have ${restoresLeft(me)} of ${STREAK_RESTORES_PER_MONTH} restores left this month.`,
        [
          { text: "Not now", style: "cancel" },
          {
            text: "Restore streak",
            onPress: () => void restoreStreakNow(queryClient, toast),
          },
        ],
      );
    },
    [toast, queryClient],
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.xs },
  flex: { flex: 1 },
});
