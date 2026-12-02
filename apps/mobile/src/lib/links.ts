import * as WebBrowser from "expo-web-browser";
import { PUBLIC_SITE_URL } from "./config";

export type SitePage = "/terms" | "/privacy" | "/child-safety";

/** Opens a page of the website in the in-app browser sheet. */
export function openSitePage(path: SitePage) {
  void WebBrowser.openBrowserAsync(`${PUBLIC_SITE_URL}${path}`).catch(
    () => undefined,
  );
}
