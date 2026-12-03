import { router } from "expo-router";
import { useMemo } from "react";
import type { TextStyle } from "react-native";
import { Text, type TextVariant } from "@/components/ui";
import { keyedTokens } from "@/lib/post-body";
import { useTheme } from "@/theme/theme";
import { openExternalLink } from "./external-link";

/**
 * Post, comment or note text with tappable links, @mentions and #hashtags,
 * the native port of apps/web components/post-body.tsx. Links confirm before
 * leaving the app. `plainLinks` is for content Uma labelled a scam: its links
 * stay plain text even after the viewer reveals it, so one tap can't open the
 * page the scam points to.
 */
export function PostBody({
  content,
  plainLinks,
  variant = "body",
  numberOfLines,
  style,
}: {
  content: string;
  plainLinks?: boolean;
  variant?: TextVariant;
  numberOfLines?: number;
  style?: TextStyle;
}) {
  const { colors } = useTheme();
  const tokens = useMemo(() => keyedTokens(content), [content]);
  const accent = { color: colors.primary };

  if (!content) return null;

  return (
    <Text variant={variant} numberOfLines={numberOfLines} style={style}>
      {tokens.map(({ token, key }) => {
        switch (token.type) {
          case "text":
            return token.text;
          case "url":
            return plainLinks ? (
              token.url
            ) : (
              <Text
                key={key}
                variant={variant}
                accessibilityRole="link"
                style={accent}
                onPress={() => openExternalLink(token.url)}
              >
                {token.url}
              </Text>
            );
          case "mention":
            return (
              <Text
                key={key}
                variant={variant}
                accessibilityRole="link"
                style={accent}
                onPress={() =>
                  router.push({
                    pathname: "/user/[username]",
                    params: { username: token.username },
                  })
                }
              >
                @{token.username}
              </Text>
            );
          case "hashtag":
            return (
              <Text key={key} variant={variant} style={accent}>
                #{token.tag}
              </Text>
            );
        }
      })}
    </Text>
  );
}
