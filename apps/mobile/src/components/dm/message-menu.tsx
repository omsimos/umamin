import type { UiDmMessage } from "@umamin/contracts/dm/client-state";
import { DM_REACTIONS } from "@umamin/contracts/dm/constants";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { NativeSheet } from "@/components/native-sheet";
import { Icon, type IconName, Text } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

type Action = {
  key: string;
  label: string;
  icon: IconName;
  destructive?: boolean;
  onPress: () => void;
};

/**
 * The long-press menu of a message: a reaction row and the actions the
 * website's bubble popover has (reply, copy, unsend or report), in the
 * system bottom sheet. A chosen action runs once the sheet is gone, so
 * Report's reason menu and Reply's keyboard don't open behind it.
 */
export function MessageMenu({
  message,
  canInteract,
  onClose,
  onReact,
  onReply,
  onCopy,
  onUnsend,
  onReport,
}: {
  message: UiDmMessage | null;
  /** False when sending is closed; reacting and replying need the same access. */
  canInteract: boolean;
  onClose: () => void;
  onReact: (message: UiDmMessage, emoji: string) => void;
  onReply: (message: UiDmMessage) => void;
  onCopy: (message: UiDmMessage) => void;
  onUnsend: (message: UiDmMessage) => void;
  onReport: (message: UiDmMessage) => void;
}) {
  const [closing, setClosing] = useState(false);
  // What to run after the sheet closes, with the message it was opened for.
  const pending = useRef<(() => void) | null>(null);

  if (!message) return null;

  const run = (fn: (m: UiDmMessage) => void) => () => {
    if (closing) return;
    pending.current = () => fn(message);
    setClosing(true);
  };

  return (
    <NativeSheet
      key={message.id}
      open={!closing}
      onClosed={() => {
        const next = pending.current;
        pending.current = null;
        setClosing(false);
        onClose();
        next?.();
      }}
    >
      <MenuContent
        message={message}
        canInteract={canInteract}
        onReact={(emoji) => run((m) => onReact(m, emoji))()}
        onReply={run(onReply)}
        onCopy={run(onCopy)}
        onUnsend={run(onUnsend)}
        onReport={run(onReport)}
      />
    </NativeSheet>
  );
}

function MenuContent({
  message,
  canInteract,
  onReact,
  onReply,
  onCopy,
  onUnsend,
  onReport,
}: {
  message: UiDmMessage;
  canInteract: boolean;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onUnsend: () => void;
  onReport: () => void;
}) {
  const { colors } = useTheme();

  const actions: Action[] = [];
  if (canInteract) {
    actions.push({
      key: "reply",
      label: "Reply",
      icon: { ios: "arrowshape.turn.up.left", android: "reply" },
      onPress: onReply,
    });
  }
  actions.push({
    key: "copy",
    label: "Copy",
    icon: { ios: "doc.on.doc", android: "content_copy" },
    onPress: onCopy,
  });
  if (message.mine) {
    actions.push({
      key: "unsend",
      label: "Unsend",
      icon: { ios: "arrow.uturn.backward", android: "undo" },
      destructive: true,
      onPress: onUnsend,
    });
  } else {
    actions.push({
      key: "report",
      label: "Report",
      icon: { ios: "flag", android: "flag" },
      destructive: true,
      onPress: onReport,
    });
  }

  return (
    <View style={styles.sheet}>
      {message.text ? (
        <Text
          variant="small"
          tone="muted"
          numberOfLines={2}
          style={styles.preview}
        >
          {message.text}
        </Text>
      ) : null}
      {canInteract ? (
        <View style={styles.reactions} accessibilityRole="toolbar">
          {DM_REACTIONS.map((emoji) => {
            const picked = message.myReaction === emoji;
            return (
              <Pressable
                key={emoji}
                accessibilityRole="button"
                accessibilityLabel={
                  picked ? `Remove reaction ${emoji}` : `React with ${emoji}`
                }
                accessibilityState={{ selected: picked }}
                onPress={() => {
                  haptics.light();
                  onReact(emoji);
                }}
                style={({ pressed }) => [
                  styles.emoji,
                  {
                    backgroundColor: picked ? colors.muted : "transparent",
                    transform: [{ scale: pressed ? 1.2 : 1 }],
                  },
                ]}
              >
                <Text style={styles.emojiText}>{emoji}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={[styles.actions, { borderColor: colors.border }]}>
        {actions.map((a) => (
          <Pressable
            key={a.key}
            accessibilityRole="button"
            onPress={a.onPress}
            style={({ pressed }) => [
              styles.action,
              pressed && { backgroundColor: colors.muted },
            ]}
          >
            <Icon
              name={a.icon}
              size={20}
              color={a.destructive ? colors.destructive : colors.foreground}
            />
            <Text tone={a.destructive ? "destructive" : "default"}>
              {a.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    gap: space.md,
  },
  preview: { textAlign: "center", paddingHorizontal: space.lg },
  reactions: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  emoji: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  emojiText: { fontSize: 28, lineHeight: 34 },
  actions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.sm,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    borderRadius: radius.lg,
  },
});
