import * as Clipboard from "expo-clipboard";
import { useCallback } from "react";
import { ActionSheetIOS, Alert, Platform, Share } from "react-native";
import { useToast } from "@/components/ui";
import { PUBLIC_SITE_URL } from "@/lib/config";
import { haptics } from "@/lib/haptics";

export function sendLinkFor(username: string) {
  return `${PUBLIC_SITE_URL}/to/${username}`;
}

/**
 * Returns `shareLink(username, { own })`: a native menu with Copy link and
 * Share, the website's "copy your link" and share button in one place.
 */
export function useShareLink() {
  const toast = useToast();

  return useCallback(
    (username: string, { own = false }: { own?: boolean } = {}) => {
      const url = sendLinkFor(username);
      const copy = async () => {
        await Clipboard.setStringAsync(url);
        haptics.success();
        toast.show("Link copied.", "success");
      };
      const share = () =>
        void Share.share(
          Platform.OS === "ios"
            ? { url }
            : {
                message: own
                  ? `Send me an anonymous message: ${url}`
                  : `Send @${username} an anonymous message: ${url}`,
              },
        ).catch(() => {});

      const title = own ? "Your link" : `@${username}'s link`;
      if (Platform.OS === "ios") {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title,
            message: url,
            options: ["Copy link", "Share", "Cancel"],
            cancelButtonIndex: 2,
          },
          (index) => {
            if (index === 0) void copy();
            if (index === 1) share();
          },
        );
        return;
      }
      Alert.alert(title, url, [
        { text: "Cancel", style: "cancel" },
        { text: "Copy link", onPress: () => void copy() },
        { text: "Share", onPress: share },
      ]);
    },
    [toast],
  );
}
