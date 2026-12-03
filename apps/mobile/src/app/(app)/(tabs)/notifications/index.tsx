import { FlashList } from "@shopify/flash-list";
import {
  type InfiniteData,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  NotificationItem,
  NotificationsResponse,
} from "@umamin/contracts/types";
import { router, Stack, useFocusEffect, useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { ListFooter } from "@/components/inbox/list-parts";
import { NotificationRow } from "@/components/notifications/notification-row";
import { PushPrompt } from "@/components/notifications/push-prompt";
import {
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Separator,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { actionError, callAction, getJson, withQuery } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const focused = useIsFocused();

  const query = useInfiniteQuery({
    queryKey: qk.notifications,
    queryFn: ({ pageParam, signal }) =>
      getJson<NotificationsResponse>(
        withQuery("/api/notifications", { cursor: pageParam }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const items = query.data?.pages.flatMap((p) => p.notifications) ?? [];
  const pageLastSeen = query.data?.pages[0]?.lastSeen;
  const newest = query.data?.pages[0]?.notifications[0];
  const seenThrough = newest ? new Date(newest.updatedAt).getTime() : null;

  // The watermark this visit started from, latched so marking them seen
  // doesn't clear the dots while the person is looking at them. A tab stays
  // mounted, so each focus starts a new visit.
  const [visitLastSeen, setVisitLastSeen] = useState<number | undefined>();
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      // Joins the first load instead of restarting it.
      void refetch({ cancelRefetch: false });
      return () => setVisitLastSeen(undefined);
    }, [refetch]),
  );
  useEffect(() => {
    if (focused && visitLastSeen === undefined && pageLastSeen !== undefined) {
      setVisitLastSeen(pageLastSeen);
    }
  }, [focused, visitLastSeen, pageLastSeen]);

  // Looking at the tab reads the notifications: move the server watermark up
  // to the newest row shown, then refresh the tab badge. Skipped when there's
  // nothing new, so revisiting costs no write.
  // The focus refetch can start before the write and land after it with the
  // old watermark; this keeps that from sending the same write again.
  const markedThrough = useRef(0);
  useEffect(() => {
    if (!focused || seenThrough === null) return;
    if (pageLastSeen !== undefined && seenThrough <= pageLastSeen) return;
    if (seenThrough <= markedThrough.current) return;
    markedThrough.current = seenThrough;
    void callAction("markNotificationsSeenAction", { seenThrough }).then(
      (res) => {
        if (actionError(res)) {
          markedThrough.current = 0;
          return;
        }
        void queryClient.invalidateQueries({ queryKey: qk.notificationBadge });
        queryClient.setQueryData<InfiniteData<NotificationsResponse>>(
          qk.notifications,
          (current) =>
            current && {
              ...current,
              pages: current.pages.map((page, i) =>
                i === 0
                  ? {
                      ...page,
                      lastSeen: Math.max(page.lastSeen ?? 0, seenThrough),
                    }
                  : page,
              ),
            },
        );
      },
    );
  }, [focused, seenThrough, pageLastSeen, queryClient]);

  const { refreshing, onRefresh } = usePullToRefresh(refetch);

  const loadMore = () => {
    if (
      query.hasNextPage &&
      !query.isFetchingNextPage &&
      !query.isFetchNextPageError
    ) {
      void query.fetchNextPage();
    }
  };

  return (
    <>
      {/* Push and per-type switches are otherwise two screens away. */}
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton
              icon={{ ios: "gearshape", android: "settings" }}
              accessibilityLabel="Notification settings"
              color={colors.foreground}
              onPress={() => router.push("/settings/notifications")}
            />
          ),
        }}
      />
      <FlashList<NotificationItem>
        data={items}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => (
          <NotificationRow
            notification={item}
            isNew={
              visitLastSeen !== undefined &&
              new Date(item.updatedAt).getTime() > visitLastSeen
            }
          />
        )}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View style={styles.header}>
            <PushPrompt />
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <LoadingState skeleton="row" />
          ) : query.isError ? (
            <ErrorState
              message="Couldn't load notifications."
              onRetry={() => void query.refetch()}
            />
          ) : (
            <EmptyState
              icon={{ ios: "bell.slash", android: "notifications_off" }}
              title="No notifications yet"
              body="Likes, comments, follows and new messages show up here."
            />
          )
        }
        ListFooterComponent={
          items.length > 0 ? (
            <ListFooter
              loading={query.isFetchingNextPage}
              failed={query.isFetchNextPageError}
              onRetry={() => void query.fetchNextPage()}
            />
          ) : null
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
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
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg, paddingBottom: space.sm },
});
