import { useQueryClient } from "@tanstack/react-query";
import { formatUsername } from "@umamin/contracts/format";
import type { PublicUserWithBadge } from "@umamin/contracts/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Alert, StyleSheet, View } from "react-native";
import { type MenuAction, useActionMenu } from "@/components/post/action-menu";
import { PostList } from "@/components/post/post-list";
import { ProfileHeader } from "@/components/profile/profile-header";
import {
  useFlags,
  useProfile,
  useProfileViewer,
  userPostsPath,
} from "@/components/profile/queries";
import { shareLink } from "@/components/profile/share";
import { useRelationship } from "@/components/profile/use-relationship";
import { useReport } from "@/components/report";
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Text,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import { canOpenChat, profileUrl } from "@/lib/profile";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { ProfileThemeProvider } from "@/theme/theme";
import { space } from "@/theme/tokens";

export default function UserProfileScreen() {
  const params = useLocalSearchParams<{ username: string }>();
  // Shared links can carry @name, like the website's /user/@name.
  const username = formatUsername(String(params.username ?? ""))
    .trim()
    .toLowerCase();
  const { user: me } = useMe();
  const profile = useProfile(username);

  if (profile.isLoading) {
    return (
      <>
        <Stack.Screen options={{ title: "" }} />
        <LoadingState />
      </>
    );
  }

  if (!profile.data) {
    const notFound =
      profile.error instanceof ApiError && profile.error.status === 404;
    return (
      <>
        <Stack.Screen options={{ title: "" }} />
        {notFound ? (
          <EmptyState
            icon={{
              ios: "person.crop.circle.badge.questionmark",
              android: "person_off",
            }}
            title="User not found"
            body="This user does not exist on Umamin."
          />
        ) : (
          <ErrorState
            message={profile.error?.message ?? "Couldn't load this profile."}
            onRetry={() => void profile.refetch()}
          />
        )}
      </>
    );
  }

  const isSelf = !!me && me.id === profile.data.id;
  return isSelf ? (
    <SelfProfile user={profile.data} />
  ) : (
    <OtherProfile user={profile.data} />
  );
}

/**
 * Pull-to-refresh on a profile reloads its header with the posts. Exact keys:
 * the posts live under the same prefix and PostList already refetches them.
 * `throwOnError` lets the pull say when the header failed to load.
 */
function useRefreshProfile(username: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries(
        { queryKey: qk.profile(username), exact: true },
        { throwOnError: true },
      ),
      queryClient.invalidateQueries(
        { queryKey: qk.profileViewer(username), exact: true },
        { throwOnError: true },
      ),
    ]);
}

/** Opening your own /user link shows your profile with an edit shortcut. */
function SelfProfile({ user }: { user: PublicUserWithBadge }) {
  const refresh = useRefreshProfile(user.username);
  return (
    <ProfileThemeProvider user={user}>
      <Stack.Screen options={{ title: `@${user.username}` }} />
      <PostList
        path={userPostsPath(user.username)}
        queryKey={qk.userPosts(user.username)}
        onRefresh={refresh}
        ListHeaderComponent={
          <ProfileHeader
            user={user}
            actions={
              <Button
                title="Edit profile"
                size="sm"
                variant="outline"
                onPress={() => router.push("/settings/profile")}
              />
            }
          />
        }
      />
    </ProfileThemeProvider>
  );
}

function OtherProfile({ user }: { user: PublicUserWithBadge }) {
  const { username } = user;
  const refresh = useRefreshProfile(username);
  const viewer = useProfileViewer(username, true);
  const flags = useFlags();
  const menu = useActionMenu();
  const report = useReport(menu.show);
  const { follow, block, mute } = useRelationship(user);

  const v = viewer.data;
  const isFollowing = v?.isFollowing === true;
  const isBlocked = v?.isBlocked === true;
  const isBlockedBy = v?.isBlockedBy === true;
  const isMuted = v?.isMuted === true;
  const showChat = canOpenChat(flags.data, v);
  // Same as the website: no follow or message across a block, either way.
  const actionsDisabled =
    !v || isBlocked || isBlockedBy || follow.isPending || block.isPending;

  const confirmBlock = () => {
    if (!v) return;
    Alert.alert(
      isBlocked ? `Unblock @${username}?` : `Block @${username}?`,
      isBlocked
        ? "They'll be able to follow you and send you messages again."
        : "They won't be able to follow you or send you messages, and you'll stop following each other. They won't be told.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: isBlocked ? "Unblock" : "Block",
          style: isBlocked ? "default" : "destructive",
          onPress: () => block.mutate(isBlocked),
        },
      ],
    );
  };

  const openMenu = () => {
    const actions: MenuAction[] = [
      {
        label: "Share profile",
        icon: { ios: "square.and.arrow.up", android: "share" },
        onPress: () => void shareLink(profileUrl(username)),
      },
    ];
    if (v) {
      actions.push(
        {
          label: isMuted ? "Unmute" : "Mute",
          icon: isMuted
            ? { ios: "speaker.wave.2", android: "volume_up" }
            : { ios: "speaker.slash", android: "volume_off" },
          onPress: () => mute.mutate(isMuted),
        },
        {
          label: isBlocked ? "Unblock" : "Block",
          icon: {
            ios: "person.crop.circle.badge.xmark",
            android: "person_off",
          },
          destructive: !isBlocked,
          onPress: confirmBlock,
        },
      );
    }
    actions.push({
      label: "Report account",
      icon: { ios: "exclamationmark.bubble", android: "flag" },
      destructive: true,
      onPress: () => report({ kind: "user", id: user.id }),
    });
    menu.show({ title: `@${username}`, actions });
  };

  return (
    <ProfileThemeProvider user={user}>
      <Stack.Screen
        options={{
          title: `@${username}`,
          headerRight: () => (
            <IconButton
              icon={{ ios: "ellipsis.circle", android: "more_vert" }}
              accessibilityLabel="More options"
              onPress={openMenu}
            />
          ),
        }}
      />
      <PostList
        path={userPostsPath(username)}
        queryKey={qk.userPosts(username)}
        onRefresh={refresh}
        ListHeaderComponent={
          <ProfileHeader
            user={user}
            actions={
              <>
                {showChat ? (
                  <IconButton
                    icon={{
                      ios: "bubble.left.and.bubble.right",
                      android: "forum",
                    }}
                    accessibilityLabel={`Chat with @${username}`}
                    onPress={() =>
                      router.push({
                        pathname: "/inbox/chats/[username]",
                        params: { username },
                      })
                    }
                  />
                ) : null}
                <IconButton
                  icon={{ ios: "envelope", android: "mail" }}
                  accessibilityLabel={`Send @${username} an anonymous message`}
                  disabled={actionsDisabled}
                  onPress={() =>
                    router.push({
                      pathname: "/to/[username]",
                      params: { username },
                    })
                  }
                />
                <Button
                  title={isFollowing ? "Following" : "Follow"}
                  size="sm"
                  variant={isFollowing ? "outline" : "primary"}
                  disabled={actionsDisabled}
                  accessibilityHint={
                    isFollowing ? "Unfollows this account" : undefined
                  }
                  onPress={() => follow.mutate(isFollowing)}
                />
              </>
            }
            footer={
              isBlocked ? (
                <View style={styles.note}>
                  <Text variant="small" tone="muted">
                    You blocked @{username}. Unblock them from the menu to
                    follow or message them.
                  </Text>
                </View>
              ) : null
            }
          />
        }
      />
      {menu.sheet}
    </ProfileThemeProvider>
  );
}

const styles = StyleSheet.create({
  note: { paddingTop: space.xs },
});
