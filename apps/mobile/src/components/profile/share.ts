import * as Clipboard from "expo-clipboard";
import { Platform, Share } from "react-native";
import { showsCopyToast } from "@/lib/copy-confirmation";
import { haptics } from "@/lib/haptics";

const LINK_COPIED = "Link copied.";

/**
 * Copies a link and confirms with a toast, like the website's Copy link. On
 * Android 13 and later the system confirms a plain copy, so only a
 * confirmation that adds an instruction shows there.
 */
export async function copyLink(
  url: string,
  toast: {
    show: (message: string, tone?: "default" | "success" | "error") => void;
  },
  confirmation = LINK_COPIED,
) {
  try {
    await Clipboard.setStringAsync(url);
    haptics.success();
    if (
      showsCopyToast(
        Platform.OS,
        Platform.Version,
        confirmation !== LINK_COPIED,
      )
    ) {
      toast.show(confirmation, "success");
    }
  } catch {
    toast.show("Couldn't copy the link.", "error");
  }
}

/**
 * Opens the native share sheet for a link. iOS takes `url` so share targets
 * get a link preview; Android only reads `message`.
 */
export async function shareLink(url: string) {
  try {
    await Share.share(Platform.OS === "ios" ? { url } : { message: url });
  } catch {
    // Dismissing the sheet isn't an error worth showing.
  }
}
