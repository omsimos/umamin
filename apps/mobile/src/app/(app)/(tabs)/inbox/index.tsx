import { FlashList } from "@shopify/flash-list";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MessagesResponse,
  MessageWithReceiver,
} from "@umamin/contracts/types";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { type ReactElement, useCallback, useEffect, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { ChatList } from "@/components/dm/chat-list";
import { useDmEnabled } from "@/components/dm/use-dm-enabled";
import { useDmUnread } from "@/components/dm/use-dm-unread";
import { ListFooter } from "@/components/inbox/list-parts";
import { ReceivedCard } from "@/components/inbox/received-card";
import { SegmentedControl } from "@/components/inbox/segmented-control";
import { SentCard } from "@/components/inbox/sent-card";
import { useShareLink } from "@/components/inbox/use-share-link";
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { getJson, withQuery } from "@/lib/api";
import { uniqueById } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";
import { hasUnreadThread } from "@/lib/thread-timeline";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

type Tab = "received" | "sent" | "chats";

function parseTab(value: unknown): Tab {
  return value === "sent" || value === "chats" ? value : "received";
}

export default function InboxScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [selected, setTab] = useState<Tab>(() => parseTab(params.tab));
  // Chats only exist while DMs are on. A link to ?tab=chats with DMs off
  // lands on Received instead of an empty segment.
  const dmEnabled = useDmEnabled();
  const dmUnread = useDmUnread();
  const tab: Tab = selected === "chats" && !dmEnabled ? "received" : selected;
  const { user } = useMe();
  const shareLink = useShareLink();
  const { colors } = useTheme();

  // A push or link to /inbox?tab=sent switches the segment even when the tab
  // is already mounted.
  useEffect(() => {
    if (params.tab) setTab(parseTab(params.tab));
  }, [params.tab]);

  // A tab stays mounted, so the lists only refetched on a pull or a push.
  // Coming back to the tab picks up new messages, replies and chats once
  // the cached copy is older than the default stale time.
  const queryClient = useQueryClient();
  useFocusEffect(
    useCallback(() => {
      for (const key of [
        qk.messages("received"),
        qk.messages("sent"),
        qk.dmUnread,
      ]) {
        void queryClient.refetchQueries({
          queryKey: key,
          type: "active",
          stale: true,
        });
      }
    }, [queryClient]),
  );

  const received = useMessages("received");
  // Loaded up front so the Sent segment can show its unread-reply dot.
  const sent = useMessages("sent");
  const sentUnread = sent.items.some((m) =>
    hasUnreadThread(m.lastReplyAt, m.senderReadAt),
  );
  const receivedUnread = received.items.some(
    (m) => !m.openedAt || hasUnreadThread(m.lastReplyAt, m.receiverReadAt),
  );

  const segments: { value: Tab; label: string; badge?: boolean }[] = [
    { value: "received", label: "Received", badge: receivedUnread },
    { value: "sent", label: "Sent", badge: sentUnread },
  ];
  if (dmEnabled) {
    segments.push({ value: "chats", label: "Chats", badge: dmUnread > 0 });
  }

  const header = (
    <View style={styles.segments}>
      <SegmentedControl
        accessibilityLabel="Inbox sections"
        segments={segments}
        value={tab}
        onChange={setTab}
      />
    </View>
  );

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: user
            ? () => (
                <IconButton
                  icon={{ ios: "link", android: "link" }}
                  accessibilityLabel="Copy or share your link"
                  color={colors.foreground}
                  onPress={() => shareLink(user.username, { own: true })}
                />
              )
            : undefined,
        }}
      />
      {tab === "chats" ? (
        <ChatList header={<View style={styles.chatsHeader}>{header}</View>} />
      ) : tab === "sent" ? (
        <MessageList
          type="sent"
          state={sent}
          header={header}
          empty={
            <EmptyState
              icon={{ ios: "paperplane", android: "send" }}
              title="Nothing sent yet"
              body="Messages you send from someone's link show up here, with their replies."
            />
          }
        />
      ) : (
        <MessageList
          type="received"
          state={received}
          header={header}
          empty={
            <EmptyState
              icon={{ ios: "tray", android: "inbox" }}
              title="No messages yet"
              body="Share your link and anonymous messages land here."
              action={
                user ? (
                  <Button
                    title="Share your link"
                    icon={{ ios: "link", android: "link" }}
                    onPress={() => shareLink(user.username, { own: true })}
                  />
                ) : undefined
              }
            />
          }
        />
      )}
    </>
  );
}

function useMessages(type: "received" | "sent") {
  const query = useInfiniteQuery({
    queryKey: qk.messages(type),
    queryFn: ({ pageParam, signal }) =>
      getJson<MessagesResponse>(
        withQuery("/api/messages", { type, cursor: pageParam }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const items = uniqueById(query.data?.pages.map((p) => p.messages) ?? []);
  return { ...query, items };
}

function MessageList({
  type,
  state,
  header,
  empty,
}: {
  type: "received" | "sent";
  state: ReturnType<typeof useMessages>;
  header: ReactElement;
  empty: ReactElement;
}) {
  const { colors } = useTheme();
  const { refreshing, onRefresh } = usePullToRefresh(state.refetch);

  const loadMore = () => {
    if (
      state.hasNextPage &&
      !state.isFetchingNextPage &&
      !state.isFetchNextPageError
    ) {
      void state.fetchNextPage();
    }
  };

  return (
    <FlashList<MessageWithReceiver>
      data={state.items}
      keyExtractor={(m) => m.id}
      // Sealed and opened received cards differ a lot in height.
      getItemType={(m) =>
        type === "sent" ? "sent" : m.openedAt ? "opened" : "sealed"
      }
      renderItem={({ item }) =>
        type === "sent" ? (
          <SentCard message={item} />
        ) : (
          <ReceivedCard message={item} />
        )
      }
      ItemSeparatorComponent={Gap}
      ListHeaderComponent={header}
      ListEmptyComponent={
        state.isPending ? (
          <LoadingState skeleton="card" />
        ) : state.isError ? (
          <ErrorState
            message="Couldn't load your messages."
            onRetry={() => void state.refetch()}
          />
        ) : (
          empty
        )
      }
      ListFooterComponent={
        state.items.length > 0 ? (
          <ListFooter
            loading={state.isFetchingNextPage}
            failed={state.isFetchNextPageError}
            onRetry={() => void state.fetchNextPage()}
          />
        ) : null
      }
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      // At the top, something new above comes into view instead of the list
      // holding on the row that was first, as the feed does.
      maintainVisibleContentPosition={{ autoscrollToTopThreshold: 80 }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.mutedForeground}
        />
      }
    />
  );
}

function Gap() {
  return <View style={styles.gap} />;
}

const styles = StyleSheet.create({
  segments: { paddingBottom: space.md },
  // Chat rows run edge to edge, so only this header gets the side padding.
  chatsHeader: { paddingHorizontal: space.lg, paddingTop: space.sm },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm },
  gap: { height: space.md },
});
