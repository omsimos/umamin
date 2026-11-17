import {
  analyzeExternalUrl,
  RISK_LABELS,
} from "@umamin/contracts/external-link";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Alert, type StyleProp, type TextStyle } from "react-native";
import { Text, type TextVariant } from "@/components/ui";
import { keyedTokens } from "@/lib/content-tokens";
import { useAuth } from "@/providers/auth";
import { useTheme } from "@/theme/theme";

/**
 * Confirms before leaving the app, warning harder on risky links (shortener,
 * plain http, raw IP, look-alike characters), like the website's
 * ExternalLink dialog.
 */
export function confirmOpenLink(href: string) {
  const info = analyzeExternalUrl(href);
  const risky = !info || info.risks.length > 0;
  const lines = [info?.hostname ?? href];
  if (info) for (const risk of info.risks) lines.push(RISK_LABELS[risk]);
  lines.push(
    risky
      ? "Only continue if you trust where it leads."
      : "This opens a site outside Umamin.",
  );
  Alert.alert(
    risky ? "This link may be unsafe" : "Open this link?",
    lines.join("\n\n"),
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Open",
        style: risky ? "destructive" : "default",
        onPress: () => void WebBrowser.openBrowserAsync(href).catch(() => {}),
      },
    ],
  );
}

/**
 * Note text with tappable links, @mentions and #hashtags. Nested Text keeps
 * it one selectable, Dynamic Type friendly paragraph.
 */
export function RichText({
  content,
  variant = "body",
  style,
  plainLinks,
}: {
  content: string;
  variant?: TextVariant;
  style?: StyleProp<TextStyle>;
  // Scam-labelled content keeps links as plain text even after a reveal, so
  // one tap can't open the page the scam points to.
  plainLinks?: boolean;
}) {
  const { colors } = useTheme();
  const { status } = useAuth();
  const link = { color: colors.primary };

  return (
    <Text variant={variant} style={style} selectable>
      {keyedTokens(content).map((token) => {
        switch (token.type) {
          case "url":
            return plainLinks ? (
              token.value
            ) : (
              <Text
                key={token.key}
                variant={variant}
                style={[style, link]}
                accessibilityRole="link"
                onPress={() => confirmOpenLink(token.value)}
              >
                {token.value}
              </Text>
            );
          case "mention":
            return (
              <Text
                key={token.key}
                variant={variant}
                style={[style, link]}
                accessibilityRole="link"
                disabled={status !== "signedIn"}
                onPress={() =>
                  router.push({
                    pathname: "/user/[username]",
                    params: { username: token.value },
                  })
                }
              >
                @{token.value}
              </Text>
            );
          case "hashtag":
            return (
              <Text key={token.key} variant={variant} style={[style, link]}>
                #{token.value}
              </Text>
            );
          default:
            return token.value;
        }
      })}
    </Text>
  );
}
