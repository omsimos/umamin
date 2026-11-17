import type { UiDmMessage } from "@umamin/contracts/dm/client-state";
import { DM_REACTIONS } from "@umamin/contracts/dm/constants";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
 * website's bubble popover has (reply, copy, unsend or report).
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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const open = message !== null;

  const run = (fn: (m: UiDmMessage) => void) => () => {
    if (!message) return;
    onClose();
    fn(message);
  };

  const actions: Action[] = [];
  if (message) {
    if (canInteract) {
      actions.push({
        key: "reply",
        label: "Reply",
        icon: { ios: "arrowshape.turn.up.left", android: "reply" },
        onPress: run(onReply),
      });
    }
    actions.push({
      key: "copy",
      label: "Copy",
      icon: { ios: "doc.on.doc", android: "content_copy" },
      onPress: run(onCopy),
    });
    if (message.mine) {
      actions.push({
        key: "unsend",
        label: "Unsend",
        icon: { ios: "arrow.uturn.backward", android: "undo" },
        destructive: true,
        onPress: run(onUnsend),
      });
    } else {
      actions.push({
        key: "report",
        label: "Report",
        icon: { ios: "flag", android: "flag" },
        destructive: true,
        onPress: run(onReport),
      });
    }
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close message options"
        style={[styles.backdrop, { backgroundColor: "rgba(0,0,0,0.4)" }]}
        onPress={onClose}
      />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.card,
            paddingBottom: insets.bottom + space.md,
          },
        ]}
        accessibilityViewIsModal
      >
        {message?.text ? (
          <Text
            variant="small"
            tone="muted"
            numberOfLines={2}
            style={styles.preview}
          >
            {message.text}
          </Text>
        ) : null}
        {canInteract && message ? (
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
                    run((m) => onReact(m, emoji))();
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
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: StyleSheet.absoluteFill,
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.xl * 2,
    borderTopRightRadius: radius.xl * 2,
    paddingTop: space.lg,
    paddingHorizontal: space.lg,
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
