import { MAX_DM_LEN } from "@umamin/contracts/dm/constants";
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { StyleSheet, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { useDockedBarPadding } from "@/components/post/use-docked-bar-padding";
import { Icon, IconButton, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

const TYPING_IDLE_MS = 2500;
/** While typing continues, "on" is re-sent this often so it doesn't expire. */
const TYPING_REFRESH_MS = 5000;

/**
 * The message field and send button, with the reply strip above it. Docked
 * under the thread inside a keyboard-controller KeyboardAvoidingView.
 */
export function DmComposer({
  onSend,
  onTyping,
  replyTo,
  onCancelReply,
}: {
  onSend: (text: string) => void;
  onTyping: (on: boolean) => void;
  replyTo: { authorLabel: string; text: string } | null;
  onCancelReply: () => void;
}) {
  const { colors } = useTheme();
  const barPadding = useDockedBarPadding();
  const [value, setValue] = useState("");
  const typingSentAt = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const canSend = value.trim().length > 0;

  const stopTyping = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = null;
    if (typingSentAt.current) {
      typingSentAt.current = 0;
      onTyping(false);
    }
  }, [onTyping]);

  useEffect(() => stopTyping, [stopTyping]);

  useEffect(() => {
    if (replyTo) inputRef.current?.focus();
  }, [replyTo]);

  function handleChange(text: string) {
    setValue(text);
    if (text.trim().length === 0) {
      stopTyping();
      return;
    }
    const now = Date.now();
    if (now - typingSentAt.current > TYPING_REFRESH_MS) {
      typingSentAt.current = now;
      onTyping(true);
    }
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }

  function send() {
    if (!canSend) return;
    onSend(value.trim());
    setValue("");
    stopTyping();
  }

  return (
    <Animated.View
      style={[
        styles.wrap,
        { borderTopColor: colors.border, backgroundColor: colors.background },
        barPadding,
      ]}
    >
      {replyTo ? (
        <View style={[styles.reply, { backgroundColor: colors.muted }]}>
          <Icon
            name={{ ios: "arrowshape.turn.up.left", android: "reply" }}
            size={16}
            color={colors.mutedForeground}
          />
          <View style={styles.flex}>
            <Text variant="caption" style={{ fontFamily: fonts.semibold }}>
              Replying to {replyTo.authorLabel}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {replyTo.text}
            </Text>
          </View>
          <IconButton
            icon={{ ios: "xmark", android: "close" }}
            accessibilityLabel="Cancel reply"
            size={30}
            color={colors.mutedForeground}
            onPress={onCancelReply}
          />
        </View>
      ) : null}
      <View style={styles.row}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={handleChange}
          onBlur={stopTyping}
          placeholder="Message"
          placeholderTextColor={colors.mutedForeground}
          selectionColor={colors.primary}
          accessibilityLabel="Message"
          maxLength={MAX_DM_LEN}
          multiline
          // Return inserts a newline in a multiline field; the button sends.
          submitBehavior="newline"
          style={[
            styles.input,
            {
              color: colors.foreground,
              backgroundColor: colors.muted,
            },
          ]}
        />
        {/* Never disabled by a pending send: the append is optimistic, and
            disabling it would drop focus and close the keyboard. */}
        <IconButton
          icon={{ ios: "arrow.up", android: "arrow_upward" }}
          accessibilityLabel="Send"
          size={38}
          disabled={!canSend}
          color={colors.primaryForeground}
          style={{ backgroundColor: colors.primary }}
          onPress={send}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    gap: space.sm,
  },
  reply: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderRadius: radius.xl,
    paddingLeft: space.md,
    paddingVertical: 4,
  },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 16,
    minHeight: 38,
    maxHeight: 140,
    borderRadius: 19,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 9,
  },
});
