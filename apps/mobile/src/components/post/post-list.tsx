import { FlashList } from "@shopify/flash-list";
import { type InfiniteData, useInfiniteQuery } from "@tanstack/react-query";
import type { FeedItem, FeedResponse } from "@umamin/contracts/types";
import { type ReactElement, useCallback, useMemo } from "react";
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
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { getJson, withQuery } from "@/lib/api";
import { refetchListOnFocus } from "@/lib/focus-refetch";
import {
  feedItemKey,
  flattenFeed,
  listShowsOwnNewPosts,
  overlayOwnFeed,
} from "@/lib/post-cache";
import { useMeUser } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { getOwnChanges } from "./cache";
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
  const user = useMeUser();
  const withCreated = listShowsOwnNewPosts(queryKey, user?.username);
  // Every own change also writes this cache, so the data changes and this
  // runs again whenever there is something new to lay on top.
  const select = useCallback(
    (data: InfiniteData<FeedResponse>) =>
      overlayOwnFeed(data, getOwnChanges(), withCreated) ?? data,
    [withCreated],
  );
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      getJson<FeedResponse>(withQuery(path, { cursor: pageParam }), signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    select,
    refetchOnWindowFocus: refetchListOnFocus,
  });
  const items = useMemo(() => flattenFeed(query.data), [query.data]);

  const { refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const { refreshing: pulling, onRefresh } = usePullToRefresh(
    useCallback(
      () => Promise.all([refetch(), refreshHeader?.()]),
      [refetch, refreshHeader],
    ),
  );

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
  if (query.isPending) empty = <LoadingState skeleton="post" />;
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
      // At the top, a post added above (yours, just published) comes into
      // view instead of the list holding on the post that was first.
      maintainVisibleContentPosition={{ autoscrollToTopThreshold: 80 }}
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
