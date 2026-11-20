import { useCallback, useState } from "react";
import {
  ActionSheetIOS,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

export type MenuAction = {
  label: string;
  icon?: IconName;
  destructive?: boolean;
  onPress: () => void;
};

export type MenuRequest = {
  title?: string;
  // A line of context under the title.
  message?: string;
  actions: MenuAction[];
};

/**
 * A "more" menu: the system action sheet on iOS and a bottom sheet on
 * Android, where a native alert can't hold more than three choices. Render
 * `sheet` somewhere in the component that calls `show`.
 */
export function useActionMenu() {
  const [request, setRequest] = useState<MenuRequest | null>(null);

  const show = useCallback((req: MenuRequest) => {
    if (req.actions.length === 0) return;
    if (Platform.OS === "ios") {
      const destructive = req.actions
        .map((a, i) => (a.destructive ? i : -1))
        .filter((i) => i >= 0);
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: req.title,
          message: req.message,
          options: [...req.actions.map((a) => a.label), "Cancel"],
          cancelButtonIndex: req.actions.length,
          destructiveButtonIndex: destructive,
        },
        (index) => req.actions[index]?.onPress(),
      );
      return;
    }
    setRequest(req);
  }, []);

  const sheet =
    Platform.OS === "ios" || !request ? null : (
      <MenuSheet request={request} onClose={() => setRequest(null)} />
    );

  return { show, sheet };
}

function MenuSheet({
  request,
  onClose,
}: {
  request: MenuRequest;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      transparent
      visible
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        accessibilityLabel="Close menu"
        style={styles.backdrop}
        onPress={onClose}
      />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.card,
            paddingBottom: insets.bottom + space.sm,
          },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        {request.title ? (
          <Text variant="label" tone="muted" style={styles.title}>
            {request.title}
          </Text>
        ) : null}
        {request.message ? (
          <Text variant="caption" tone="muted" style={styles.message}>
            {request.message}
          </Text>
        ) : null}
        {request.actions.map((action) => (
          <Pressable
            key={action.label}
            accessibilityRole="menuitem"
            onPress={() => {
              onClose();
              action.onPress();
            }}
            android_ripple={{ color: colors.muted }}
            style={styles.item}
          >
            {action.icon ? (
              <Icon
                name={action.icon}
                size={22}
                color={
                  action.destructive ? colors.destructive : colors.foreground
                }
              />
            ) : null}
            <Text
              variant="bodyMedium"
              tone={action.destructive ? "destructive" : "default"}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    borderTopLeftRadius: radius.xl * 2,
    borderTopRightRadius: radius.xl * 2,
    paddingTop: space.sm,
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: space.sm,
  },
  title: { paddingHorizontal: space.xl, paddingVertical: space.sm },
  message: {
    paddingHorizontal: space.xl,
    paddingBottom: space.sm,
    marginTop: -space.xs,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg,
    minHeight: 52,
    paddingHorizontal: space.xl,
  },
});
