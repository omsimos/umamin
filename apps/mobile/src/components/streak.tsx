import {
  displayStreak,
  type StreakState,
  streakTier,
} from "@umamin/contracts/streak";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text } from "@/components/ui";
import { space } from "@/theme/tokens";
import { streakColors } from "@/theme/tokens";

/**
 * The streak bolt and count, shown on profiles and next to author names.
 * Hidden below 2 days, like the website (STREAK_MIN_DISPLAY). Pressing it opens
 * the best-streak leaderboard unless `static` is set.
 */
export function StreakBadge({
  state,
  size = "sm",
  static: isStatic,
}: {
  state: StreakState;
  size?: "sm" | "md";
  static?: boolean;
}) {
  const streak = displayStreak(state);
  if (!streak) return null;
  const color = streakColors[streakTier(streak)];
  const iconSize = size === "sm" ? 12 : 16;

  const content = (
    <View style={styles.row}>
      <Icon
        name={{ ios: "bolt.fill", android: "bolt" }}
        size={iconSize}
        color={color}
      />
      <Text
        variant={size === "sm" ? "caption" : "label"}
        style={{ color, fontVariant: ["tabular-nums"] }}
      >
        {streak}
      </Text>
    </View>
  );

  if (isStatic) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${streak} day streak. Opens the leaderboard.`}
      hitSlop={6}
      onPress={() =>
        router.push({ pathname: "/leaderboard", params: { tab: "streak" } })
      }
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.xs / 2 },
});
