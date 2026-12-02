import { onlineManager } from "@tanstack/react-query";
import { type ReactNode, useSyncExternalStore } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";
import { Skeleton, type SkeletonShape } from "./skeleton";
import { Text } from "./text";

const subscribeOnline = (onChange: () => void) =>
  onlineManager.subscribe(onChange);
const isOnline = () => onlineManager.isOnline();

/**
 * A screen or list that's loading. Pass `skeleton` for a list whose rows
 * have a known shape, so placeholder rows stand in for a lone spinner.
 */
export function LoadingState({ skeleton }: { skeleton?: SkeletonShape } = {}) {
  const { colors } = useTheme();
  // Queries pause while offline, so the spinner would never stop. They resume
  // by themselves on reconnect, and this goes back to the spinner.
  const online = useSyncExternalStore(subscribeOnline, isOnline);
  if (!online) {
    return (
      <EmptyState
        icon={{ ios: "wifi.slash", android: "wifi_off" }}
        title="You're offline"
        body="This will load when you're back online."
      />
    );
  }
  if (skeleton) return <Skeleton shape={skeleton} />;
  return (
    <View style={styles.center} accessibilityLabel="Loading">
      <ActivityIndicator color={colors.mutedForeground} />
    </View>
  );
}

export function ErrorState({
  message = "Couldn't load this.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.center}>
      <Icon
        name={{ ios: "exclamationmark.triangle", android: "warning" }}
        size={28}
      />
      <Text variant="body" tone="muted" style={styles.text}>
        {message}
      </Text>
      {onRetry ? (
        <Button
          title="Try again"
          variant="outline"
          size="sm"
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      {icon ? (
        <Icon name={icon} size={32} color={colors.mutedForeground} />
      ) : null}
      <Text variant="heading" style={styles.text}>
        {title}
      </Text>
      {body ? (
        <Text variant="small" tone="muted" style={styles.text}>
          {body}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

export function Separator() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.border,
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.md,
    padding: space.xl,
    minHeight: 240,
  },
  text: { textAlign: "center" },
});
