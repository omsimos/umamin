import { onlineManager } from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, Text, useToast } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

const subscribe = (onChange: () => void) => onlineManager.subscribe(onChange);
const isOnline = () => onlineManager.isOnline();

/**
 * The website's "You're offline" notice. Stays up while NetInfo reports no
 * connection (query-client wires it into onlineManager, which also pauses
 * queries), then a "Back online" toast. Without it a tap that can't reach the
 * server just looks broken.
 */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, isOnline);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      AccessibilityInfo.announceForAccessibility(
        "You're offline. Some things won't work until you're back online.",
      );
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      toast.show("Back online", "success");
    }
  }, [online, toast]);

  if (online) return null;
  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { top: insets.top + space.xs }]}
    >
      <View style={[styles.pill, { backgroundColor: colors.foreground }]}>
        <Icon
          name={{ ios: "wifi.slash", android: "wifi_off" }}
          size={14}
          color={colors.background}
        />
        <Text variant="label" style={{ color: colors.background }}>
          You're offline
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingVertical: space.xs,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
  },
});
