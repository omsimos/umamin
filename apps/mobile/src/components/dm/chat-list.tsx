import { FlashList } from "@shopify/flash-list";
import {
  type InfiniteData,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  DmThreadItem,
  DmThreadsResponse,
} from "@umamin/contracts/dm/types";
import { router } from "expo-router";
import { type ReactElement, useCallback } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { useActionMenu } from "@/components/post/action-menu";
import {
  Avatar,
  EmptyState,
  ErrorState,
  LoadingState,
  Text,
  useToast,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { actionError, callAction, getJson, withQuery } from "@/lib/api";
import { threadPreview, unreadLabel } from "@/lib/dm/connection";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { shortTimeAgo } from "@/lib/time";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";
import { useFeatureFlags } from "./use-dm-enabled";

type ThreadsData = InfiniteData<DmThreadsResponse, string | null>;

function ThreadRow({
  thread,
  onDelete,
}: {
  thread: DmThreadItem;
  onDelete: (thread: DmThreadItem) => void;
}) {
  const { colors } = useTheme();
  const name = thread.peer.displayName ?? thread.peer.username;
  const menu = useActionMenu();
  const badge = unreadLabel(thread.unread);
  const unread = badge !== null;

  const openMenu = () => {
    haptics.medium();
    menu.show({
      title: name,
      actions: [
        {
          label: "View profile",
          icon: { ios: "person.crop.circle", android: "account_circle" },
          onPress: () => openProfile(thread.peer.username),
        },
        {
          label: "Delete chat",
          icon: { ios: "trash", android: "delete" },
          destructive: true,
          onPress: () => onDelete(thread),
        },
      ],
    });
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${threadPreview(thread)}. ${shortTimeAgo(thread.lastMessageAt)}${unread ? `. ${thread.unread} unread` : ""}`}
      accessibilityHint="Opens the chat. Long press for more options."
      accessibilityActions={[{ name: "longpress", label: "More options" }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "longpress") openMenu();
      }}
      onPress={() =>
        router.push({
          pathname: "/inbox/chats/[username]",
          params: { username: thread.peer.username },
        })
      }
      onLongPress={openMenu}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      <View>
        <Avatar uri={thread.peer.imageUrl} name={name} size={52} />
        {badge ? (
          <View
            style={[
              styles.badge,
              {
                backgroundColor: colors.primary,
                borderColor: colors.background,
              },
            ]}
          >
            <Text
              variant="caption"
              style={[styles.badgeText, { color: colors.primaryForeground }]}
            >
              {badge}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text
            variant={unread ? "bodyMedium" : "body"}
            numberOfLines={1}
            style={[styles.name, unread && styles.bold]}
          >
            {name}
          </Text>
          <Text
            variant="caption"
            tone="muted"
            numberOfLines={1}
            style={styles.time}
          >
            {shortTimeAgo(thread.lastMessageAt)}
          </Text>
        </View>
        <Text
          variant="small"
          tone={unread ? "default" : "muted"}
          numberOfLines={1}
          style={unread ? styles.medium : undefined}
        >
          {threadPreview(thread)}
        </Text>
      </View>
      {unread ? (
        <View
          style={[styles.dot, { backgroundColor: colors.primary }]}
          accessible={false}
        />
      ) : null}
      {menu.sheet}
    </Pressable>
  );
}

function openProfile(username: string) {
  router.push({ pathname: "/user/[username]", params: { username } });
}

/**
 * The Chats segment of the Inbox tab: one row per conversation, newest first,
 * with the peer, the last message and an unread count. Long press a row to
 * delete the chat from your side.
 */
/**
 * `header` goes inside the list, so the list stays the screen's first child
 * and the large title collapses on scroll (the same as the other inbox
 * segments).
 */
export function ChatList({ header }: { header?: ReactElement }) {
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const flags = useFeatureFlags();
  const enabled = flags.data?.dm ?? false;

  const query = useInfiniteQuery({
    queryKey: qk.dmThreads,
    queryFn: ({ pageParam, signal }) =>
      getJson<DmThreadsResponse>(
        withQuery("/api/dm/threads", { cursor: pageParam }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
    // Coming back from a chat should show it read.
    refetchOnMount: true,
    staleTime: 10_000,
  });

  const threads = query.data?.pages.flatMap((p) => p.data) ?? [];

  const { refetch } = query;
  const { refreshing, onRefresh } = usePullToRefresh(
    useCallback(() => {
      // The Inbox tab badge and the Chats dot read the unread count, not
      // this list, so a pull refreshes both.
      void queryClient.invalidateQueries({ queryKey: qk.dmUnread });
      return refetch();
    }, [refetch, queryClient]),
  );

  const deleteThread = useCallback(
    (thread: DmThreadItem) => {
      const name = thread.peer.displayName ?? thread.peer.username;
      Alert.alert(
        "Delete chat?",
        `This removes the chat from your list. ${name} still has their copy.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              const key = qk.dmThreads;
              const previous = queryClient.getQueryData<ThreadsData>(key);
              queryClient.setQueryData<ThreadsData>(key, (data) =>
                data
                  ? {
                      ...data,
                      pages: data.pages.map((p) => ({
                        ...p,
                        data: p.data.filter(
                          (t) => t.threadId !== thread.threadId,
                        ),
                      })),
                    }
                  : data,
              );
              const error = actionError(
                await callAction("hideDmThreadAction", {
                  username: thread.peer.username,
                }),
              );
              if (error) {
                queryClient.setQueryData(key, previous);
                toast.show(error, "error");
                return;
              }
              void queryClient.invalidateQueries({ queryKey: qk.dmUnread });
            },
          },
        ],
      );
    },
    [queryClient, toast],
  );

  let empty: ReactElement;
  if (flags.isPending || (enabled && query.isPending)) {
    empty = <LoadingState skeleton="row" />;
  } else if (!enabled) {
    empty = (
      <EmptyState
        icon={{ ios: "bubble.left.and.bubble.right", android: "forum" }}
        title="Chats aren't available right now"
      />
    );
  } else if (query.isError && !query.data) {
    empty = (
      <ErrorState
        message="Couldn't load your chats."
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    empty = (
      <EmptyState
        icon={{ ios: "bubble.left.and.bubble.right", android: "forum" }}
        title="No chats yet"
        body="When you and someone follow each other, tap Chat on their profile to start a conversation."
      />
    );
  }

  return (
    <FlashList
      data={threads}
      keyExtractor={(t) => t.threadId}
      renderItem={({ item }) => (
        <ThreadRow thread={item} onDelete={deleteThread} />
      )}
      // At the top, something new above comes into view instead of the list
      // holding on the row that was first, as the feed does.
      maintainVisibleContentPosition={{ autoscrollToTopThreshold: 80 }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.mutedForeground}
        />
      }
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) {
          void query.fetchNextPage();
        }
      }}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={
        query.isFetchingNextPage ? (
          <ActivityIndicator
            style={styles.footer}
            color={colors.mutedForeground}
          />
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
  },
  body: { flex: 1, gap: 2 },
  titleLine: { flexDirection: "row", alignItems: "baseline", gap: space.sm },
  name: { flex: 1 },
  // Without these Android clipped "just now" to "just".
  time: { flexShrink: 0 },
  bold: { fontFamily: fonts.bold },
  medium: { fontFamily: fonts.medium },
  badge: {
    position: "absolute",
    right: -4,
    bottom: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: radius.full,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 10, lineHeight: 12, fontFamily: fonts.semibold },
  dot: { width: 10, height: 10, borderRadius: 5 },
  footer: { paddingVertical: space.lg },
});
