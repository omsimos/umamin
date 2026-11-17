import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Button, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

/**
 * Pull-to-refresh state that only spins for the pull itself, not for the
 * background refetches TanStack Query runs on its own.
 */
export function useRefresh(refresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);
  return { refreshing, onRefresh };
}

/** The bottom of a paged list: a spinner while loading, a retry after a failure. */
export function ListFooter({
  loading,
  failed,
  onRetry,
}: {
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const { colors } = useTheme();
  if (loading) {
    return (
      <View style={styles.footer}>
        <ActivityIndicator color={colors.mutedForeground} />
      </View>
    );
  }
  if (failed) {
    return (
      <View style={styles.footer}>
        <Text variant="small" tone="muted">
          Couldn't load more.
        </Text>
        <Button
          title="Try again"
          variant="outline"
          size="sm"
          onPress={onRetry}
        />
      </View>
    );
  }
  return <View style={styles.spacer} />;
}

const styles = StyleSheet.create({
  footer: { alignItems: "center", gap: space.sm, paddingVertical: space.lg },
  spacer: { height: space.xl },
});
