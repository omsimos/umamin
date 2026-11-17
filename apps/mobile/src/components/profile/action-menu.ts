import { ActionSheetIOS, Alert, Platform } from "react-native";

export type MenuOption = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
};

/**
 * A native menu: an action sheet on iOS. Android alerts hold three buttons at
 * most, Cancel included, so a menu of three or more shows the first option
 * and a "More" button that opens the rest.
 */
export function showActionMenu({
  title,
  message,
  options,
}: {
  title?: string;
  message?: string;
  options: MenuOption[];
}) {
  if (options.length === 0) return;

  if (Platform.OS === "ios") {
    const destructive = options
      .map((o, i) => (o.destructive ? i : -1))
      .filter((i) => i >= 0);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: [...options.map((o) => o.label), "Cancel"],
        cancelButtonIndex: options.length,
        destructiveButtonIndex: destructive.length ? destructive : undefined,
      },
      (index) => options[index]?.onPress(),
    );
    return;
  }

  const fits = options.length <= 2;
  const shown = fits ? options : options.slice(0, 1);
  const rest = fits ? [] : options.slice(1);
  Alert.alert(
    title ?? "",
    message,
    [
      { text: "Cancel", style: "cancel" },
      ...shown.map((o) => ({
        text: o.label,
        style: o.destructive ? ("destructive" as const) : ("default" as const),
        onPress: o.onPress,
      })),
      ...(rest.length
        ? [
            {
              text: "More",
              onPress: () => showActionMenu({ title, message, options: rest }),
            },
          ]
        : []),
    ],
    { cancelable: true },
  );
}
