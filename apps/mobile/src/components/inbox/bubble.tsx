import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/**
 * One chat bubble: incoming on the left in the muted color, outgoing on the
 * right in primary. The native version of @umamin/ui's ChatBubble.
 */
export function Bubble({
  side,
  children,
  tight,
  pending,
}: {
  side: "incoming" | "outgoing";
  children: ReactNode;
  // Same sender as the bubble above: less space between them.
  tight?: boolean;
  // Sent optimistically and not confirmed yet.
  pending?: boolean;
}) {
  const { colors } = useTheme();
  const outgoing = side === "outgoing";
  return (
    <View
      style={[
        styles.row,
        { justifyContent: outgoing ? "flex-end" : "flex-start" },
        { marginTop: tight ? 2 : space.sm },
      ]}
    >
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: outgoing ? colors.primary : colors.muted,
            opacity: pending ? 0.6 : 1,
          },
          outgoing ? styles.outgoing : styles.incoming,
        ]}
      >
        {typeof children === "string" ? (
          <Text
            selectable
            variant="body"
            style={{
              color: outgoing ? colors.primaryForeground : colors.foreground,
            }}
          >
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.xl + 4,
  },
  incoming: { borderBottomLeftRadius: radius.sm },
  outgoing: { borderBottomRightRadius: radius.sm },
});
