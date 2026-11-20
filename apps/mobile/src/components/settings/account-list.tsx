import { FlashList } from "@shopify/flash-list";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { CursorPage, FeedAuthor } from "@umamin/contracts/types";
import { router } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  type IconName,
  LoadingState,
  Separator,
  Text,
  useToast,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { actionError, callAction, getJson, withQuery } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { shortTimeAgo } from "@/lib/time";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

type Listed = FeedAuthor & { listedAt: Date | string };

function agoText(date: Date | string) {
  const short = shortTimeAgo(date);
  return short === "just now" || !short ? short : `${short} ago`;
}

/**
 * The Blocked and Muted settings lists: same paging, rows and removal, with
 * a different source, action and wording. Port of the website's
 * AccountListSection.
 */
export function AccountList<T extends FeedAuthor>({
  queryKey,
  path,
  listedAt,
  removeAction,
  removeLabel,
  pastTense,
  emptyTitle,
  emptyBody,
  emptyIcon,
  onRemoved,
}: {
  queryKey: readonly unknown[];
  path: string;
  listedAt: (item: T) => Date | string;
  removeAction: string;
  removeLabel: string;
  pastTense: string;
  emptyTitle: string;
  emptyBody?: string;
  emptyIcon?: IconName;
  onRemoved: (account: { id: string; username: string }) => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { colors } = useTheme();

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      getJson<CursorPage<T>>(withQuery(path, { cursor: pageParam }), signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const { refreshing, onRefresh } = usePullToRefresh(query.refetch);

  const remove = useMutation({
    mutationFn: async (account: { id: string; username: string }) => {
      const error = actionError(
        await callAction(removeAction, { userId: account.id }),
      );
      if (error) throw new Error(error);
      return account;
    },
    onSuccess: (account) => {
      queryClient.setQueryData<InfiniteData<CursorPage<T>>>(
        queryKey,
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              data: page.data.filter((item) => item.id !== account.id),
            })),
          },
      );
      // Their posts and notes come back into the lists.
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: qk.notes });
      queryClient.removeQueries({
        queryKey: qk.profileViewer(account.username),
      });
      onRemoved(account);
    },
    onError: (err) => {
      toast.show(
        err.message || `Couldn't ${removeLabel.toLowerCase()} this account.`,
        "error",
      );
    },
  });

  const items: Listed[] =
    query.data?.pages.flatMap((page) =>
      page.data.map((item) => ({ ...item, listedAt: listedAt(item) })),
    ) ?? [];

  if (query.isLoading) return <LoadingState />;
  if (query.error && !query.data) {
    return (
      <ErrorState
        message={query.error.message}
        onRetry={() => void query.refetch()}
      />
    );
  }

  return (
    <FlashList
      data={items}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      refreshing={refreshing}
      onRefresh={onRefresh}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) {
          void query.fetchNextPage();
        }
      }}
      ItemSeparatorComponent={Separator}
      ListEmptyComponent={
        <EmptyState icon={emptyIcon} title={emptyTitle} body={emptyBody} />
      }
      ListFooterComponent={
        query.isFetchingNextPage ? (
          <ActivityIndicator
            style={styles.footer}
            color={colors.mutedForeground}
          />
        ) : null
      }
      renderItem={({ item }) => {
        const name = item.displayName || item.username;
        const removing = remove.isPending && remove.variables?.id === item.id;
        return (
          <View style={styles.row}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${name}, @${item.username}`}
              style={styles.identity}
              onPress={() =>
                router.push({
                  pathname: "/user/[username]",
                  params: { username: item.username },
                })
              }
            >
              <Avatar uri={item.imageUrl} name={name} size={40} />
              <View style={styles.text}>
                <Text variant="label" numberOfLines={1}>
                  {name}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  @{item.username} · {pastTense} {agoText(item.listedAt)}
                </Text>
              </View>
            </Pressable>
            <Button
              title={removeLabel}
              size="sm"
              variant="outline"
              loading={removing}
              disabled={removing}
              onPress={() =>
                remove.mutate({ id: item.id, username: item.username })
              }
            />
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  identity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
  },
  text: { flex: 1, gap: 2 },
  footer: { padding: space.lg },
});
