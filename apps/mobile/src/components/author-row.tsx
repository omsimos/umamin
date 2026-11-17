import { hasPlusFeatures } from "@umamin/contracts/plus";
import { hasUmaminPro } from "@umamin/contracts/pro";
import type { FeedAuthorWithBadge } from "@umamin/contracts/types";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Avatar, Text } from "@/components/ui";
import { shortTimeAgo } from "@/lib/time";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { GroupBadge, groupBadgeA11y } from "./group-badge";
import { StreakBadge } from "./streak";
import { isVerified, VerifiedBadge } from "./verified-badge";

/**
 * Avatar, name, verified check, @username, group tag, Pro chip, streak and
 * time: the header of every post, comment and note. Pressing it opens the
 * profile; pressing the group tag opens the group.
 */
export function AuthorRow({
  author,
  createdAt,
  avatarSize = 40,
  trailing,
  disabled,
}: {
  author: FeedAuthorWithBadge;
  createdAt?: Date | string | null;
  avatarSize?: number;
  // Usually a "more" menu button.
  trailing?: ReactNode;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const name = author.displayName || author.username;
  const time = createdAt ? shortTimeAgo(createdAt) : "";

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${name}${isVerified(author.username) ? ", verified" : ""}, @${author.username}`}
        {...(disabled ? {} : groupBadgeA11y(author.groupBadge))}
        disabled={disabled}
        onPress={() =>
          router.push({
            pathname: "/user/[username]",
            params: { username: author.username },
          })
        }
        style={styles.identity}
      >
        <Avatar
          uri={author.imageUrl}
          name={name}
          size={avatarSize}
          ring={hasPlusFeatures(author)}
        />
        <View style={styles.text}>
          <View style={styles.nameLine}>
            <Text variant="label" numberOfLines={1} style={styles.shrink}>
              {name}
            </Text>
            <VerifiedBadge username={author.username} size={14} />
            {hasUmaminPro(author.proUntil) ? (
              <View style={[styles.chip, { backgroundColor: colors.primary }]}>
                <Text
                  variant="caption"
                  style={{ color: colors.primaryForeground, fontSize: 10 }}
                >
                  PRO
                </Text>
              </View>
            ) : null}
            <GroupBadge badge={author.groupBadge} linked={!disabled} />
            <StreakBadge state={author} />
          </View>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            @{author.username}
            {time ? ` · ${time}` : ""}
          </Text>
        </View>
      </Pressable>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  identity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  text: { flex: 1, gap: 1 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: space.xs },
  shrink: { flexShrink: 1 },
  chip: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: radius.sm },
});
