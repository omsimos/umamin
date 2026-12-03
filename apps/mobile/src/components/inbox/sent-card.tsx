import type { MessageWithReceiver } from "@umamin/contracts/types";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Avatar, Icon, Text } from "@/components/ui";
import { hasUnreadThread } from "@/lib/thread-timeline";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Bubble } from "./bubble";
import { agoLabel } from "./received-card";

/** A message you sent: who to, their question, your words and their reply. */
export function SentCard({ message }: { message: MessageWithReceiver }) {
  const { colors } = useTheme();
  const receiver = message.receiver;
  const name = receiver?.displayName || receiver?.username || "Someone";
  const unread = hasUnreadThread(message.lastReplyAt, message.senderReadAt);
  const replied = !!message.reply || !!message.lastReplyAt;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Message to ${name}`}
      accessibilityHint="Opens the conversation"
      onPress={() =>
        router.push({
          pathname: "/inbox/[messageId]",
          params: { messageId: message.id },
        })
      }
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.header}>
        <Avatar uri={receiver?.imageUrl} name={name} size={28} />
        <Text variant="label" numberOfLines={1} style={styles.flex}>
          To {receiver ? `@${receiver.username}` : name}
        </Text>
        <Text
          variant="caption"
          tone="muted"
          numberOfLines={1}
          style={styles.time}
        >
          {agoLabel(message.createdAt)}
        </Text>
      </View>

      <View>
        <Bubble side="incoming">{message.question}</Bubble>
        <Bubble side="outgoing">{message.content}</Bubble>
        {message.reply ? (
          <Bubble side="incoming">{message.reply}</Bubble>
        ) : null}
      </View>

      <View style={styles.footer}>
        <Icon
          name={{
            ios: replied ? "bubble.left.and.bubble.right" : "clock",
            android: replied ? "forum" : "schedule",
          }}
          size={14}
          color={colors.mutedForeground}
        />
        <Text variant="caption" tone="muted">
          {replied ? "View conversation" : "Waiting for a reply"}
        </Text>
        {unread ? (
          <View
            accessibilityLabel="New reply"
            style={[styles.dot, { backgroundColor: colors.primary }]}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm },
  flex: { flex: 1 },
  // The name gives way first; the time always shows whole.
  time: { flexShrink: 0 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
    marginTop: space.xs,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
