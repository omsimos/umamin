import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { PostList } from "@/components/post/post-list";
import {
  ProfileShortcuts,
  YourLinkCard,
} from "@/components/profile/own-profile-links";
import { ProfileHeader } from "@/components/profile/profile-header";
import { userPostsPath } from "@/components/profile/queries";
import {
  Button,
  ErrorState,
  IconButton,
  LoadingState,
  Text,
} from "@/components/ui";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { ProfileThemeProvider } from "@/theme/theme";
import { space } from "@/theme/tokens";

export default function ProfileScreen() {
  const { user, isLoading, error, refetch, dataUpdatedAt } = useMe();

  // The post list owns pull-to-refresh, so the header refreshes its own data
  // when the tab comes back into view with data older than half a minute.
  useFocusEffect(
    useCallback(() => {
      if (Date.now() - dataUpdatedAt > 30_000) void refetch();
    }, [refetch, dataUpdatedAt]),
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: user ? `@${user.username}` : "Profile",
          headerRight: () => (
            <IconButton
              icon={{ ios: "gearshape", android: "settings" }}
              accessibilityLabel="Settings"
              onPress={() => router.push("/settings")}
            />
          ),
        }}
      />
      {isLoading && !user ? (
        <LoadingState />
      ) : !user ? (
        <ErrorState
          message={error?.message ?? "Couldn't load your profile."}
          onRetry={() => void refetch()}
        />
      ) : (
        <ProfileThemeProvider user={user}>
          <PostList
            path={userPostsPath(user.username)}
            queryKey={qk.userPosts(user.username)}
            onRefresh={refetch}
            emptyTitle="You haven't posted yet"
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
                footer={
                  <View style={styles.footer}>
                    <YourLinkCard username={user.username} />
                    <ProfileShortcuts />
                    <Text variant="heading" style={styles.postsTitle}>
                      Posts
                    </Text>
                  </View>
                }
              />
            }
          />
        </ProfileThemeProvider>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.lg, marginTop: space.sm },
  postsTitle: { marginTop: space.sm },
});
