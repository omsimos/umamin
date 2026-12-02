import type { UiDmMessage } from "@umamin/contracts/dm/client-state";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text } from "@/components/ui";
import { reactionLabel } from "@/lib/dm/thread";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

/** One DM row: a bubble you long press for reactions and actions. */
export const MessageBubble = memo(function MessageBubble({
  message,
  peerName,
  runStart,
  seen,
  highlighted,
  onOpenMenu,
  onRetry,
  onJumpTo,
}: {
  message: UiDmMessage;
  peerName: string;
  /** First of a run from one side, which gets more space above it. */
  runStart: boolean;
  /** The newest of my messages the peer has read. */
  seen: boolean;
  highlighted: boolean;
  onOpenMenu: (message: UiDmMessage) => void;
  onRetry: (clientId: string) => void;
  onJumpTo: (messageId: string) => void;
}) {
  const { colors } = useTheme();
  const { mine, delivery } = message;
  const reactions = reactionLabel(message);
  const align = mine ? styles.end : styles.start;

  if (message.text === null) {
    return (
      <View style={[styles.row, align, runStart && styles.runStart]}>
        <View
          style={[styles.bubble, styles.unsent, { borderColor: colors.border }]}
        >
          <Text variant="small" tone="muted" style={styles.italic}>
            {mine ? "You unsent a message" : `${peerName} unsent a message`}
          </Text>
        </View>
      </View>
    );
  }

  const replyTo = message.replyTo;

  return (
    <View style={[styles.row, align, runStart && styles.runStart]}>
      {replyTo ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reply to ${replyTo.mine ? "you" : peerName}: ${replyTo.text ?? "Unsent message"}. Go to that message.`}
          onPress={() => onJumpTo(replyTo.id)}
          style={[
            styles.quote,
            {
              backgroundColor: colors.muted,
              borderLeftColor: mine ? colors.primary : colors.border,
            },
          ]}
        >
          <Text variant="caption" style={styles.quoteAuthor}>
            {replyTo.mine ? "You" : peerName}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {replyTo.text ?? "Unsent message"}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${mine ? "You" : peerName} said: ${message.text}${delivery === "sending" ? ", sending" : ""}`}
        accessibilityHint={
          delivery ? undefined : "Long press for reactions and options."
        }
        accessibilityActions={
          delivery ? undefined : [{ name: "longpress", label: "Options" }]
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "longpress") onOpenMenu(message);
        }}
        disabled={!!delivery}
        delayLongPress={300}
        onLongPress={() => onOpenMenu(message)}
        style={({ pressed }) => [
          styles.bubble,
          {
            backgroundColor: mine ? colors.primary : colors.muted,
            opacity: delivery === "sending" ? 0.7 : delivery ? 0.6 : 1,
            transform: [{ scale: pressed ? 0.98 : 1 }],
            borderColor: highlighted ? colors.ring : "transparent",
          },
          reactions ? styles.withReaction : null,
        ]}
      >
        <Text
          selectable={false}
          style={{ color: mine ? colors.primaryForeground : colors.foreground }}
        >
          {message.text}
        </Text>
        {reactions ? (
          <View
            style={[
              styles.reactions,
              mine ? styles.reactionsStart : styles.reactionsEnd,
              { backgroundColor: colors.muted, borderColor: colors.background },
            ]}
          >
            <Text variant="caption">{reactions}</Text>
          </View>
        ) : null}
      </Pressable>
      {delivery === "failed" ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => message.clientId && onRetry(message.clientId)}
          style={styles.footer}
        >
          <Icon
            name={{ ios: "exclamationmark.circle", android: "error" }}
            size={14}
            color={colors.destructive}
          />
          <Text variant="caption" tone="destructive">
            Not delivered. Tap to retry.
          </Text>
        </Pressable>
      ) : seen ? (
        <Text variant="caption" tone="muted" style={styles.footer}>
          Seen
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.md, marginTop: 2, maxWidth: "100%" },
  runStart: { marginTop: space.md },
  start: { alignItems: "flex-start" },
  end: { alignItems: "flex-end" },
  bubble: {
    maxWidth: "80%",
    paddingHorizontal: 14,
    paddingVertical: space.sm,
    borderRadius: 20,
    borderWidth: 2,
  },
  unsent: { backgroundColor: "transparent", borderWidth: 1 },
  italic: { fontStyle: "italic" },
  withReaction: { marginBottom: 14 },
  quote: {
    maxWidth: "75%",
    borderLeftWidth: 2,
    borderRadius: radius.lg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 2,
  },
  quoteAuthor: { fontFamily: fonts.semibold },
  reactions: {
    position: "absolute",
    bottom: -14,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: 2,
  },
  reactionsStart: { left: 8 },
  reactionsEnd: { right: 8 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
    paddingHorizontal: 4,
  },
});
