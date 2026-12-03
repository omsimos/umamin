import {
  analyzeExternalUrl,
  RISK_LABELS,
} from "@umamin/contracts/external-link";
import * as WebBrowser from "expo-web-browser";
import { Alert } from "react-native";

/**
 * Asks before leaving the app for a link in a post, comment or note, and
 * warns harder when the link looks risky (port of apps/web
 * components/external-link.tsx). The page opens in the in-app browser.
 */
export function openExternalLink(href: string) {
  const info = analyzeExternalUrl(href);
  const risky = !info || info.risks.length > 0;
  const where = info?.hostname ?? href;

  const lines = [where === href ? href : `${where}\n${href}`];
  if (risky) {
    lines.push(
      ...(info?.risks.map((r) => `• ${RISK_LABELS[r]}`) ?? []),
      "Only continue if you trust where it leads.",
    );
  }

  Alert.alert(
    risky ? "This link may be unsafe" : "Open this link?",
    lines.join("\n\n"),
    [
      { text: "Cancel", style: "cancel" },
      {
        text: risky ? "Open anyway" : "Open link",
        style: risky ? "destructive" : "default",
        onPress: () => {
          void WebBrowser.openBrowserAsync(href).catch(() => {});
        },
      },
    ],
  );
}
