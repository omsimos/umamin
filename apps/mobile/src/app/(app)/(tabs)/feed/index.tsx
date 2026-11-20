import { router, Stack } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { PostList } from "@/components/post/post-list";
import { SegmentedControl } from "@/components/post/segmented-control";
import { IconButton } from "@/components/ui";
import { withQuery } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

type FeedSort = "hot" | "following" | "latest";

// The website's order. It offers Following only when signed in, which this
// screen always is.
const SORTS = [
  { value: "hot", label: "Hot" },
  { value: "following", label: "Following" },
  { value: "latest", label: "Latest" },
] as const;

export default function FeedScreen() {
  const { colors } = useTheme();
  // Kept for the session: the tab's screen stays mounted when you switch tabs.
  const [sort, setSort] = useState<FeedSort>("hot");

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton
              icon={{ ios: "square.and.pencil", android: "edit_square" }}
              accessibilityLabel="New post"
              color={colors.primary}
              onPress={() => router.push("/compose")}
            />
          ),
        }}
      />
      <PostList
        key={sort}
        path={withQuery("/api/posts", { sort })}
        queryKey={qk.feed(sort)}
        emptyTitle="No posts yet"
        emptyBody={
          sort === "following"
            ? "Posts and reposts from people you follow show up here."
            : "Start the conversation by creating a new post."
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <SegmentedControl
              accessibilityLabel="Sort the feed"
              options={SORTS}
              value={sort}
              onChange={setSort}
            />
          </View>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg, paddingVertical: space.sm },
});
