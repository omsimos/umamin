import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Icon, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/**
 * A scrolling form that stays above the keyboard. The stack header sits on
 * top, so iOS gets the automatic content inset and no top safe area.
 */
export function FormScreen({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A line with "or" between the password form and the provider buttons. */
export function OrDivider() {
  const { colors } = useTheme();
  return (
    <View style={styles.divider} accessible={false}>
      <View style={[styles.rule, { backgroundColor: colors.border }]} />
      <Text variant="caption" tone="muted">
        or
      </Text>
      <View style={[styles.rule, { backgroundColor: colors.border }]} />
    </View>
  );
}

/**
 * The website's /banned page as an inline notice. A password login reaches it
 * only after the password was right, so the server's message carries the
 * reason when a moderator gave one.
 */
export function SuspendedNotice({ message }: { message: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[styles.notice, { borderColor: colors.destructive }]}
    >
      <Icon
        name={{ ios: "exclamationmark.shield.fill", android: "gpp_maybe" }}
        size={22}
        color={colors.destructive}
      />
      <View style={styles.flex}>
        <Text variant="bodyMedium">Account suspended</Text>
        <Text variant="small" tone="muted">
          {message}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: space.xl, gap: space.lg },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginVertical: space.xs,
  },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  notice: {
    flexDirection: "row",
    gap: space.md,
    padding: space.lg,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
});
