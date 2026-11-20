import { useCallback, useRef, useState } from "react";
import {
  ActionSheetIOS,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { NativeSheet } from "@/components/native-sheet";
import { Icon, type IconName, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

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

type ShownMenu = { id: number; request: MenuRequest; open: boolean };

/**
 * A "more" menu: the system action sheet on iOS and a Material 3 bottom
 * sheet on Android, where a native alert can't hold more than three choices.
 * Render `sheet` somewhere in the component that calls `show`.
 */
export function useActionMenu() {
  const [menu, setMenu] = useState<ShownMenu | null>(null);
  // Whether a sheet is on screen, closing included. A ref, because `show`
  // can run in the same tap that closes the last sheet.
  const mounted = useRef(false);
  // A menu asked for while another was still closing, such as Report's
  // reasons. It opens once the first sheet is gone, so two never stack.
  const queued = useRef<MenuRequest | null>(null);
  const nextId = useRef(0);

  const present = useCallback((request: MenuRequest) => {
    mounted.current = true;
    nextId.current += 1;
    setMenu({ id: nextId.current, request, open: true });
  }, []);

  const close = useCallback(() => {
    setMenu((m) => (m?.open ? { ...m, open: false } : m));
  }, []);

  const show = useCallback(
    (req: MenuRequest) => {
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
      if (mounted.current) {
        queued.current = req;
        close();
        return;
      }
      present(req);
    },
    [close, present],
  );

  const onClosed = useCallback(() => {
    mounted.current = false;
    const next = queued.current;
    queued.current = null;
    if (next) present(next);
    else setMenu(null);
  }, [present]);

  const sheet =
    Platform.OS === "ios" || !menu ? null : (
      <NativeSheet key={menu.id} open={menu.open} onClosed={onClosed}>
        <MenuContent
          request={menu.request}
          onSelect={(action) => {
            // A second tap while the sheet slides away does nothing.
            if (!menu.open) return;
            // The sheet starts closing first, so an action that opens another
            // menu queues behind it.
            close();
            action.onPress();
          }}
        />
      </NativeSheet>
    );

  return { show, sheet };
}

function MenuContent({
  request,
  onSelect,
}: {
  request: MenuRequest;
  onSelect: (action: MenuAction) => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.content}>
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
          onPress={() => onSelect(action)}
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
            style={styles.label}
          >
            {action.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.sm },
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
  label: { flexShrink: 1 },
});
