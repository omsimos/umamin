import { FlashList } from "@shopify/flash-list";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  FollowListResponse,
  FollowListUser,
} from "@umamin/contracts/types";
import {
  type ReactElement,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { AuthorRow } from "@/components/author-row";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Separator,
  useToast,
} from "@/components/ui";
import { actionError, callAction, getJson, withQuery } from "@/lib/api";
import {
  type FollowTab,
  followListPath,
  isFollowListKey,
  needsNextPage,
  patchFollowListUser,
  settleFollow,
} from "@/lib/follow-list";
import { haptics } from "@/lib/haptics";
import { uniqueById } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

type FollowResult = { alreadyFollowing?: boolean; alreadyRemoved?: boolean };

/**
 * One profile's followers or following, newest first, with a Follow button on
 * each row. Port of the list in the website's follow-list-drawer.tsx.
 */
export function FollowList({
  username,
  tab,
  header,
}: {
  username: string;
  tab: FollowTab;
  header?: ReactElement;
}) {
  const { colors } = useTheme();
  const { user: me } = useMe();
  const queryKey = qk.followList(username, tab);

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      getJson<FollowListResponse>(
        withQuery(followListPath(username, tab), { cursor: pageParam }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const { data, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage } =
    query;
  const users = useMemo(
    () => uniqueById(data?.pages.map((page) => page.data) ?? []),
    [data],
  );
  const viewerId = data?.pages[0]?.viewerId ?? me?.id ?? null;
  const follow = useFollowFromList(queryKey);

  useEffect(() => {
    if (
      needsNextPage(data, {
        hasNextPage,
        isFetching,
        isError: query.isFetchNextPageError,
      })
    ) {
      void fetchNextPage();
    }
  }, [
    data,
    hasNextPage,
    isFetching,
    query.isFetchNextPageError,
    fetchNextPage,
  ]);

  // Only a pull shows the spinner; background refetches stay quiet.
  const [pulling, setPulling] = useState(false);
  const { refetch } = query;
  const onRefresh = useCallback(async () => {
    setPulling(true);
    try {
      await refetch();
    } finally {
      setPulling(false);
    }
  }, [refetch]);

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const pendingId = follow.isPending ? follow.variables?.id : undefined;
  const toggleFollow = follow.mutate;
  const renderItem = useCallback(
    ({ item }: { item: FollowListUser }) => (
      <View style={styles.row}>
        <AuthorRow
          author={item}
          trailing={
            item.id === viewerId ? null : (
              <Button
                title={item.isFollowing ? "Following" : "Follow"}
                size="sm"
                variant={item.isFollowing ? "outline" : "primary"}
                disabled={item.id === pendingId}
                accessibilityHint={
                  item.isFollowing ? `Unfollows @${item.username}` : undefined
                }
                onPress={() => toggleFollow(item)}
              />
            )
          }
        />
      </View>
    ),
    [viewerId, pendingId, toggleFollow],
  );

  let empty: ReactElement;
  if (query.isPending) empty = <LoadingState />;
  else if (query.isError)
    empty = (
      <ErrorState
        message="Couldn't load this list. Please try again later."
        onRetry={() => void refetch()}
      />
    );
  else
    empty = (
      <EmptyState
        icon={{ ios: "person.2", android: "group" }}
        title={
          tab === "followers" ? "No followers yet" : "Not following anyone yet"
        }
      />
    );

  return (
    <FlashList
      data={users}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      extraData={`${viewerId}:${pendingId ?? ""}`}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={
        isFetchingNextPage ? (
          <View style={styles.footer}>
            <ActivityIndicator color={colors.mutedForeground} />
          </View>
        ) : query.isFetchNextPageError ? (
          <ErrorState
            message="Couldn't load more."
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

/**
 * Follow or unfollow a listed account, flipped in the list before the server
 * answers. One mutation for the whole list: FlashList recycles rows, so state
 * held in a row would follow the view to another account.
 */
function useFollowFromList(queryKey: ReturnType<typeof qk.followList>) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user: me } = useMe();

  const setFollowing = (userId: string, isFollowing: boolean) =>
    queryClient.setQueryData<InfiniteData<FollowListResponse>>(
      queryKey,
      (current) =>
        patchFollowListUser(current, userId, (u) => ({ ...u, isFollowing })),
    );

  return useMutation({
    mutationFn: async (user: FollowListUser) => {
      const res = await callAction<{ success: true } & FollowResult>(
        user.isFollowing ? "unfollowUserAction" : "followUserAction",
        { userId: user.id },
      );
      const error = actionError(res);
      if (error) throw new Error(error);
      return res as FollowResult;
    },
    onMutate: async (user) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      setFollowing(user.id, !user.isFollowing);
    },
    // Roll back only this row, so another row's tap in flight keeps its flip.
    onError: (err, user) => {
      setFollowing(user.id, user.isFollowing);
      haptics.error();
      toast.show(err.message || "Couldn't update follow.", "error");
    },
    onSuccess: (res, user) => {
      const settled = settleFollow(user.isFollowing, res);
      setFollowing(user.id, settled.isFollowing);
      if (!settled.changed) return;

      // Their profile, your own counts and your feed carry the follow this
      // row just changed.
      void queryClient.invalidateQueries({
        queryKey: qk.profile(user.username),
        exact: true,
      });
      void queryClient.invalidateQueries({
        queryKey: qk.profileViewer(user.username),
      });
      void queryClient.invalidateQueries({ queryKey: qk.me });
      if (me) {
        void queryClient.invalidateQueries({
          queryKey: qk.profile(me.username),
          exact: true,
        });
      }
      void queryClient.invalidateQueries({ queryKey: qk.dmThreads });
      void queryClient.invalidateQueries({ queryKey: qk.feed("following") });
      // Not this list: an unfollowed row stays, like on the website, so the
      // tap can be undone.
      void queryClient.invalidateQueries({
        predicate: (q) =>
          isFollowListKey(q.queryKey) &&
          !(q.queryKey[1] === queryKey[1] && q.queryKey[2] === queryKey[2]),
      });
    },
  });
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.lg, paddingVertical: space.md },
  footer: { paddingVertical: space.xl, alignItems: "center" },
});
