import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

// The website's aura icon (Lucide's shield-user) on each platform.
export const AURA_ICON = {
  ios: "person.badge.shield.checkmark",
  android: "shield_person",
} as const;

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/**
 * A profile's aura score (`user.points`). The server awards and reverses it;
 * the app only shows it. Pressing it opens the all-time aura leaderboard.
 */
export function AuraBadge({ points }: { points: number | null | undefined }) {
  const { colors } = useTheme();
  const value = points ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} aura. Opens the leaderboard.`}
      hitSlop={6}
      onPress={() =>
        router.push({ pathname: "/leaderboard", params: { tab: "aura" } })
      }
    >
      <View style={styles.row}>
        <Icon name={AURA_ICON} size={14} color={colors.mutedForeground} />
        <Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>
          {compact.format(value)}
        </Text>
        <Text variant="label" tone="muted">
          aura
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.xs },
});
