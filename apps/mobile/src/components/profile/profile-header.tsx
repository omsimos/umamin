import { hasPlusFeatures } from "@umamin/contracts/plus";
import { activeProTheme, hasUmaminPro } from "@umamin/contracts/pro";
import type { PublicUserWithBadge } from "@umamin/contracts/types";
import { Image } from "expo-image";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AuraBadge } from "@/components/aura";
import { StreakBadge } from "@/components/streak";
import { Avatar, Icon, Text } from "@/components/ui";
import { VerifiedBadge } from "@/components/verified-badge";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { ProfileSongCard } from "./profile-song";

const AVATAR = 84;

const count = new Intl.NumberFormat("en");
const joined = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});

function openFollows(username: string, tab: "followers" | "following") {
  router.push({
    pathname: "/user/[username]/follows",
    params: { username, tab },
  });
}

function joinedLabel(createdAt: Date | string | null | undefined) {
  if (!createdAt) return null;
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? null : `Joined ${joined.format(date)}`;
}

/**
 * The top of a profile, own or someone else's: banner, avatar, names, bio,
 * counts, aura, streak and the pinned song. Render it inside
 * ProfileThemeProvider so a Pro theme recolors it.
 */
export function ProfileHeader({
  user,
  actions,
  footer,
}: {
  user: PublicUserWithBadge;
  // Beside the avatar: Edit and Share on your own profile, Follow on others.
  actions?: ReactNode;
  // Below the details, e.g. a blocked-account note or shortcut rows.
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const name = user.displayName?.trim() || user.username;
  const themed = !!activeProTheme(user);
  const joinedText = joinedLabel(user.createdAt);

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.banner,
          {
            // A themed profile tints the empty banner, like the website.
            backgroundColor: themed ? `${colors.primary}26` : colors.muted,
          },
        ]}
      >
        {user.bannerImageUrl ? (
          <Image
            source={{ uri: user.bannerImageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </View>

      <View style={styles.avatarRow}>
        <View
          style={[styles.avatarHalo, { backgroundColor: colors.background }]}
        >
          <Avatar
            uri={user.imageUrl}
            name={name}
            size={AVATAR}
            ring={hasPlusFeatures(user)}
          />
        </View>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>

      <View style={styles.details}>
        <View>
          <View style={styles.nameLine}>
            <Text
              variant="title"
              accessibilityRole="header"
              numberOfLines={2}
              style={styles.shrink}
            >
              {name}
            </Text>
            <VerifiedBadge username={user.username} size={20} />
            {hasUmaminPro(user.proUntil) ? (
              <View style={[styles.chip, { backgroundColor: colors.primary }]}>
                <Text
                  variant="caption"
                  style={{ color: colors.primaryForeground, fontSize: 10 }}
                >
                  PRO
                </Text>
              </View>
            ) : null}
            {user.groupBadge ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Group ${user.groupBadge.tag}`}
                hitSlop={6}
                onPress={() =>
                  router.push({
                    pathname: "/groups/[tag]",
                    params: { tag: user.groupBadge?.tag ?? "" },
                  })
                }
                style={[styles.chip, { backgroundColor: colors.muted }]}
              >
                <Text variant="caption" tone="muted" style={{ fontSize: 11 }}>
                  {user.groupBadge.tag}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text variant="small" tone="muted">
            @{user.username}
          </Text>
        </View>

        {user.bio?.trim() ? <Text variant="body">{user.bio}</Text> : null}

        <View style={styles.statsLine}>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => openFollows(user.username, "followers")}
          >
            <Text variant="small" tone="muted">
              <Text variant="label">
                {count.format(user.followerCount ?? 0)}
              </Text>{" "}
              {user.followerCount === 1 ? "follower" : "followers"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => openFollows(user.username, "following")}
          >
            <Text variant="small" tone="muted">
              <Text variant="label">
                {count.format(user.followingCount ?? 0)}
              </Text>{" "}
              following
            </Text>
          </Pressable>
        </View>

        <View style={styles.metaLine}>
          <AuraBadge points={user.points} />
          <StreakBadge state={user} size="md" />
          {user.quietMode ? (
            <View
              style={[styles.quiet, { backgroundColor: colors.muted }]}
              accessibilityLabel="In quiet mode. Not taking messages right now."
            >
              <Icon
                name={{ ios: "moon.fill", android: "bedtime" }}
                size={12}
                color={colors.mutedForeground}
              />
              <Text variant="caption" tone="muted">
                In quiet mode
              </Text>
            </View>
          ) : null}
        </View>

        {joinedText ? (
          <View style={styles.joined}>
            <Icon
              name={{ ios: "calendar", android: "calendar_month" }}
              size={14}
              color={colors.mutedForeground}
            />
            <Text variant="caption" tone="muted">
              {joinedText}
            </Text>
          </View>
        ) : null}

        {user.music ? <ProfileSongCard music={user.music} /> : null}

        {footer}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: space.lg },
  banner: {
    marginHorizontal: space.lg,
    aspectRatio: 3,
    borderRadius: radius.xl,
    overflow: "hidden",
  },
  avatarRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: space.lg + space.md,
    marginTop: -AVATAR / 2,
  },
  avatarHalo: { padding: 4, borderRadius: AVATAR },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingBottom: space.xs,
  },
  details: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md },
  nameLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space.sm,
  },
  shrink: { flexShrink: 1 },
  chip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm },
  statsLine: { flexDirection: "row", gap: space.lg },
  metaLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space.lg,
  },
  quiet: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  joined: { flexDirection: "row", alignItems: "center", gap: space.xs },
});
