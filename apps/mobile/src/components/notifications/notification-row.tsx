import { formatNotificationText } from "@umamin/contracts/notification-text";
import type { NotificationItem } from "@umamin/contracts/types";
import { type Href, router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Avatar, Icon, Text } from "@/components/ui";
import { notificationPath } from "@/lib/deep-link";
import { shortTimeAgo } from "@/lib/time";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

// Anonymous messages and thread follow-ups never name anyone, even if a row
// somehow carries an actor.
const ANONYMOUS = new Set<NotificationItem["type"]>(["message", "thread"]);

export function NotificationRow({
  notification,
  isNew,
}: {
  notification: NotificationItem;
  isNew: boolean;
}) {
  const { colors } = useTheme();
  const anonymous = ANONYMOUS.has(notification.type);
  const actor = anonymous ? null : notification.actor;
  const actorName = actor ? actor.displayName || actor.username : null;
  const text = formatNotificationText(
    notification.type,
    notification.count,
    actorName,
  );
  const path = notificationPath(notification);
  const time = shortTimeAgo(notification.updatedAt);

  return (
    <Pressable
      accessibilityRole={path ? "button" : undefined}
      accessibilityLabel={`${isNew ? "New. " : ""}${text}. ${time}`}
      disabled={!path}
      onPress={() => path && router.push(path as Href)}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? colors.muted : "transparent" },
      ]}
    >
      {anonymous ? (
        <View style={[styles.icon, { backgroundColor: colors.muted }]}>
          <Icon
            name={
              notification.type === "message"
                ? { ios: "envelope.fill", android: "mail" }
                : {
                    ios: "bubble.left.and.bubble.right.fill",
                    android: "forum",
                  }
            }
            size={18}
            color={colors.primary}
          />
        </View>
      ) : (
        <Avatar uri={actor?.imageUrl} name={actorName} size={40} />
      )}
      <View style={styles.text}>
        <Text variant="small">{text}</Text>
        {notification.preview ? (
          <Text variant="small" tone="muted" numberOfLines={1}>
            {notification.preview}
          </Text>
        ) : null}
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {time}
        </Text>
      </View>
      {isNew ? (
        <View style={[styles.dot, { backgroundColor: colors.primary }]} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
