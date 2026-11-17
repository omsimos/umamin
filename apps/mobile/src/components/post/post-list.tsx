import { FlashList } from "@shopify/flash-list";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { FeedItem, FeedResponse } from "@umamin/contracts/types";
import { type ReactElement, useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Separator,
} from "@/components/ui";
import { getJson, withQuery } from "@/lib/api";
import { feedItemKey, flattenFeed } from "@/lib/post-cache";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { PostCard } from "./post-card";

export type PostListProps = {
  // A cursor-paginated read that returns `{ data: FeedItem[], nextCursor }`,
  // e.g. `/api/posts?sort=hot` or `/api/public/user/<username>/posts`.
  path: string;
  queryKey: readonly unknown[];
  ListHeaderComponent?: ReactElement;
  // Pull-to-refresh also runs this, so a header above the posts (a profile)
  // refreshes with them.
  onRefresh?: () => Promise<unknown>;
  emptyTitle?: string;
  emptyBody?: string;
};

/**
 * The feed and a profile's posts: posts and reposts with pull-to-refresh and
 * infinite scroll, 20 per page.
 */
export function PostList({
  path,
  queryKey,
  ListHeaderComponent,
  onRefresh: refreshHeader,
  emptyTitle = "No posts yet",
  emptyBody,
}: PostListProps) {
  const { colors } = useTheme();
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      getJson<FeedResponse>(withQuery(path, { cursor: pageParam }), signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = useMemo(() => flattenFeed(query.data), [query.data]);

  // Only a pull shows the spinner; background refetches stay quiet.
  const [pulling, setPulling] = useState(false);
  const { refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const onRefresh = useCallback(async () => {
    setPulling(true);
    try {
      await Promise.all([refetch(), refreshHeader?.()]);
    } finally {
      setPulling(false);
    }
  }, [refetch, refreshHeader]);

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const renderItem = useCallback(
    ({ item }: { item: FeedItem }) => (
      <PostCard
        post={item.post}
        repost={item.type === "repost" ? item.repost : undefined}
      />
    ),
    [],
  );

  let empty: ReactElement;
  if (query.isPending) empty = <LoadingState />;
  else if (query.isError)
    empty = (
      <ErrorState
        message={query.error.message}
        onRetry={() => void refetch()}
      />
    );
  else
    empty = (
      <EmptyState
        icon={{ ios: "text.bubble", android: "forum" }}
        title={emptyTitle}
        body={emptyBody}
      />
    );

  return (
    <FlashList
      data={items}
      keyExtractor={feedItemKey}
      renderItem={renderItem}
      getItemType={(item) =>
        item.post.images?.length
          ? "image"
          : item.post.poll
            ? "poll"
            : item.post.quotedPostId
              ? "quote"
              : "text"
      }
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={empty}
      ListFooterComponent={
        isFetchingNextPage ? (
          <View style={styles.footer}>
            <ActivityIndicator color={colors.mutedForeground} />
          </View>
        ) : query.isFetchNextPageError ? (
          <ErrorState
            message="Couldn't load more posts."
            onRetry={() => void fetchNextPage()}
          />
        ) : null
      }
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={onRefresh}
          tintColor={colors.mutedForeground}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: { paddingVertical: space.xl, alignItems: "center" },
});
