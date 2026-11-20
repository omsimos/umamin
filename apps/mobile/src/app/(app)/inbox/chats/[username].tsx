import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { UiDmMessage } from "@umamin/contracts/dm/client-state";
import { seenMessageId } from "@umamin/contracts/dm/client-state";
import type { DmErrorCode } from "@umamin/contracts/dm/protocol";
import type {
  DmPeerResponse,
  DmReplyPreview,
} from "@umamin/contracts/dm/types";
import * as Clipboard from "expo-clipboard";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DmComposer } from "@/components/dm/composer";
import { MessageBubble } from "@/components/dm/message-bubble";
import { MessageMenu } from "@/components/dm/message-menu";
import { pickDmReportReason } from "@/components/dm/report-reason";
import { useDmConversation } from "@/components/dm/use-dm-conversation";
import { useFeatureFlags } from "@/components/dm/use-dm-enabled";
import { useActionMenu } from "@/components/post/action-menu";
import {
  Avatar,
  Button,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Text,
  useToast,
} from "@/components/ui";
import { ApiError, actionError, callAction, getJson } from "@/lib/api";
import { dmErrorMessage, dmReportErrorMessage } from "@/lib/dm/connection";
import { newestSeq, newPeerMessages, startsRun } from "@/lib/dm/thread";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

type Peer = DmPeerResponse["peer"];

/** How far from the bottom (px) still counts as reading the newest messages. */
const NEAR_BOTTOM_PX = 120;
const HIGHLIGHT_MS = 1500;

export default function ChatScreen() {
  const { username = "" } = useLocalSearchParams<{ username: string }>();
  const flags = useFeatureFlags();
  const dmOn = flags.data?.dm ?? false;

  const peerQuery = useQuery({
    queryKey: qk.dmPeer(username),
    queryFn: async ({ signal }) => {
      try {
        return await getJson<DmPeerResponse>(
          `/api/dm/peer/${encodeURIComponent(username)}`,
          signal,
        );
      } catch (err) {
        // A block, an unknown user and the flag being off all read as 404.
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },
    enabled: dmOn && username.length > 0,
    // Follow state changes on the other person's phone.
    staleTime: 0,
  });

  if (flags.isPending || (dmOn && peerQuery.isPending)) {
    return (
      <>
        <Stack.Screen options={{ title: `@${username}` }} />
        <LoadingState />
      </>
    );
  }
  if (!dmOn) return <Unavailable username={username} reason="missing" />;
  if (peerQuery.isError) {
    return (
      <>
        <Stack.Screen options={{ title: `@${username}` }} />
        <ErrorState
          message="Couldn't open this chat."
          onRetry={() => void peerQuery.refetch()}
        />
      </>
    );
  }
  const peer = peerQuery.data;
  if (!peer) return <Unavailable username={username} reason="missing" />;
  if (!peer.canMessage && !peer.hasThread) {
    return <Unavailable username={username} reason="not-mutual" />;
  }
  return <Conversation key={peer.peer.id} peer={peer.peer} />;
}

function Unavailable({
  username,
  reason,
}: {
  username: string;
  reason: "missing" | "not-mutual" | "closed" | "busy" | "outdated";
}) {
  const copy = {
    missing: "This chat isn't available.",
    "not-mutual": `You can message @${username} once you follow each other.`,
    closed: "This chat is no longer available.",
    busy: "This chat is open on too many devices. Close it on one and try again.",
    outdated:
      "This version of Umamin can't open chats anymore. Update the app to keep chatting.",
  }[reason];
  return (
    <View style={styles.center}>
      <Stack.Screen options={{ title: `@${username}` }} />
      <Text tone="muted" style={styles.centerText}>
        {copy}
      </Text>
      {reason === "not-mutual" ? (
        <Button
          title="View profile"
          variant="outline"
          size="sm"
          onPress={() => openProfile(username)}
        />
      ) : null}
    </View>
  );
}

function openProfile(username: string) {
  router.push({ pathname: "/user/[username]", params: { username } });
}

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const a = Keyboard.addListener(showEvent, () => setShown(true));
    const b = Keyboard.addListener(hideEvent, () => setShown(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return shown;
}

function Conversation({ peer }: { peer: Peer }) {
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const keyboardShown = useKeyboardShown();
  const chatMenu = useActionMenu();
  const peerName = peer.displayName ?? peer.username;

  const onError = useCallback(
    (code: DmErrorCode) => toast.show(dmErrorMessage(code), "error"),
    [toast],
  );
  const convo = useDmConversation(peer.username, onError);
  const { state } = convo;
  const meta = state.meta;
  const canSend = meta?.canSend ?? false;
  const messages = state.messages;

  const [menuFor, setMenuFor] = useState<UiDmMessage | null>(null);
  const [replyTarget, setReplyTarget] = useState<UiDmMessage | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  // The list and the unread badge reflect what was read or sent here.
  useEffect(
    () => () => {
      void queryClient.invalidateQueries({ queryKey: qk.dmThreads });
      void queryClient.invalidateQueries({ queryKey: qk.dmUnread });
    },
    [queryClient],
  );

  // ── scrolling ──
  const listRef = useRef<FlashListRef<UiDmMessage>>(null);
  const [atBottom, setAtBottom] = useState(true);
  const atBottomRef = useRef(true);
  // The newest message the reader had seen when they scrolled up.
  const [anchorSeq, setAnchorSeq] = useState(0);
  const latestSeq = newestSeq(messages);
  const unseen = atBottom ? 0 : newPeerMessages(messages, anchorSeq);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      const near =
        contentOffset.y + layoutMeasurement.height >=
        contentSize.height - NEAR_BOTTOM_PX;
      if (near === atBottomRef.current) return;
      atBottomRef.current = near;
      if (!near) setAnchorSeq(latestSeq);
      setAtBottom(near);
    },
    [latestSeq],
  );

  const scrollToEnd = useCallback(() => {
    listRef.current?.scrollToEnd({ animated: true });
  }, []);

  // An own send lands in view even after scrolling up.
  const last = messages.at(-1);
  const ownSendId = last?.mine && last.delivery === "sending" ? last.id : null;
  useEffect(() => {
    if (ownSendId) scrollToEnd();
  }, [ownSendId, scrollToEnd]);

  useEffect(() => {
    if (!highlightId) return;
    const t = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => clearTimeout(t);
  }, [highlightId]);

  const jumpTo = useCallback(
    (messageId: string) => {
      const index = messages.findIndex((m) => m.id === messageId);
      if (index < 0) {
        toast.show("That message is further back in the chat.");
        return;
      }
      void listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.5,
      });
      setHighlightId(messageId);
    },
    [messages, toast],
  );

  // ── actions ──
  const blockPeer = useCallback(() => {
    Alert.alert(
      `Block @${peer.username}?`,
      "They won't be able to message you, and this chat closes for both of you.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            const error = actionError(
              await callAction("blockUserAction", { userId: peer.id }),
            );
            if (error) {
              toast.show(error, "error");
              return;
            }
            void queryClient.invalidateQueries({ queryKey: qk.blocked });
            void queryClient.invalidateQueries({ queryKey: qk.me });
            void queryClient.invalidateQueries({ queryKey: ["dm"] });
            void queryClient.invalidateQueries({
              queryKey: qk.messages("received"),
            });
            queryClient.removeQueries({
              queryKey: qk.profileViewer(peer.username),
            });
            toast.show(`Blocked @${peer.username}`, "success");
            router.back();
          },
        },
      ],
    );
  }, [peer, queryClient, toast]);

  const deleteChat = useCallback(() => {
    Alert.alert(
      "Delete chat?",
      `This removes the chat from your list. ${peerName} still has their copy.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const error = actionError(
              await callAction("hideDmThreadAction", {
                username: peer.username,
              }),
            );
            if (error) {
              toast.show(error, "error");
              return;
            }
            router.back();
          },
        },
      ],
    );
  }, [peer.username, peerName, toast]);

  const { show: showMenu } = chatMenu;
  const openChatMenu = useCallback(() => {
    // The action sheet the rest of the app uses; an Android alert lined the
    // three choices up with no way to cancel but tapping outside.
    showMenu({
      title: peerName,
      actions: [
        {
          label: "View profile",
          icon: { ios: "person.crop.circle", android: "account_circle" },
          onPress: () => openProfile(peer.username),
        },
        {
          label: "Delete chat",
          icon: { ios: "trash", android: "delete" },
          destructive: true,
          onPress: deleteChat,
        },
        {
          label: `Block @${peer.username}`,
          icon: { ios: "nosign", android: "block" },
          destructive: true,
          onPress: blockPeer,
        },
      ],
    });
  }, [showMenu, peer.username, peerName, deleteChat, blockPeer]);

  const report = useCallback(
    (message: UiDmMessage) => {
      pickDmReportReason(showMenu, peerName, async (reason) => {
        const res = await convo.report(message.id, reason);
        if (!res.ok) {
          toast.show(dmReportErrorMessage(res.code), "error");
          return;
        }
        toast.show("Thanks. A moderator will review it.", "success");
        Alert.alert(`Also block ${peerName}?`, undefined, [
          { text: "Not now", style: "cancel" },
          { text: "Block", style: "destructive", onPress: blockPeer },
        ]);
      });
    },
    [showMenu, convo, peerName, toast, blockPeer],
  );

  const unsend = useCallback(
    (message: UiDmMessage) => {
      Alert.alert("Unsend message?", `${peerName} won't see it anymore.`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unsend",
          style: "destructive",
          onPress: async () => {
            const res = await convo.unsend(message.id);
            if (!res.ok) toast.show(dmErrorMessage(res.code), "error");
          },
        },
      ]);
    },
    [convo, peerName, toast],
  );

  const react = useCallback(
    async (message: UiDmMessage, emoji: string) => {
      const res = await convo.react(message.id, emoji);
      if (!res.ok) toast.show(dmErrorMessage(res.code), "error");
    },
    [convo, toast],
  );

  const copy = useCallback(
    async (message: UiDmMessage) => {
      await Clipboard.setStringAsync(message.text ?? "");
      toast.show("Copied.");
    },
    [toast],
  );

  const openMenu = useCallback((m: UiDmMessage) => {
    haptics.medium();
    Keyboard.dismiss();
    setMenuFor(m);
  }, []);

  const composerReply = useMemo(
    () =>
      replyTarget && replyTarget.text !== null
        ? {
            authorLabel: replyTarget.mine ? "yourself" : peerName,
            text: replyTarget.text,
          }
        : null,
    [replyTarget, peerName],
  );
  const replyPreview: DmReplyPreview | null =
    replyTarget && replyTarget.text !== null
      ? { id: replyTarget.id, mine: replyTarget.mine, text: replyTarget.text }
      : null;

  const seenId = seenMessageId(messages, meta?.peerReadSeq ?? 0);

  // ── header ──
  const presence =
    state.status !== "open"
      ? null
      : convo.peerTyping
        ? "typing"
        : meta?.peerOnline
          ? "online"
          : null;
  const statusLine = convo.peerTyping
    ? "Typing…"
    : state.status !== "open"
      ? "Connecting…"
      : meta?.peerOnline
        ? "Online"
        : `@${peer.username}`;

  const header = (
    <Stack.Screen
      options={{
        title: peerName,
        headerTitle: () => (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${peerName}, ${statusLine}. View profile.`}
            onPress={() => openProfile(peer.username)}
            style={styles.headerTitle}
          >
            <View>
              <Avatar uri={peer.imageUrl} name={peerName} size={32} />
              {presence ? (
                <View
                  style={[
                    styles.presence,
                    {
                      backgroundColor: colors.primary,
                      borderColor: colors.background,
                    },
                  ]}
                />
              ) : null}
            </View>
            <View style={styles.headerText}>
              <Text
                variant="label"
                numberOfLines={1}
                style={{ fontFamily: fonts.semibold }}
              >
                {peerName}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {statusLine}
              </Text>
            </View>
          </Pressable>
        ),
        headerRight: () => (
          <IconButton
            icon={{ ios: "ellipsis.circle", android: "more_vert" }}
            accessibilityLabel="Chat options"
            onPress={openChatMenu}
          />
        ),
      }}
    />
  );

  if (state.status === "busy") {
    return <Unavailable username={peer.username} reason="busy" />;
  }
  if (state.status === "unavailable") {
    return <Unavailable username={peer.username} reason="closed" />;
  }
  if (state.status === "outdated") {
    return <Unavailable username={peer.username} reason="outdated" />;
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
      {header}
      {state.status === "connecting" && !meta ? (
        <View style={styles.flex}>
          <LoadingState />
        </View>
      ) : (
        <View style={styles.flex}>
          <FlashList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={({ item, index }) => (
              <MessageBubble
                message={item}
                peerName={peerName}
                runStart={startsRun(messages, index)}
                // Only on the very last bubble, like the website.
                seen={item.id === seenId && item.id === last?.id}
                highlighted={item.id === highlightId}
                onOpenMenu={openMenu}
                onRetry={convo.retry}
                onJumpTo={jumpTo}
              />
            )}
            extraData={`${seenId}:${highlightId}`}
            maintainVisibleContentPosition={{
              autoscrollToBottomThreshold: 0.2,
              startRenderingFromBottom: true,
            }}
            onStartReached={convo.loadOlder}
            onStartReachedThreshold={0.3}
            onScroll={onScroll}
            scrollEventThrottle={100}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              state.loadingOlder ? (
                <ActivityIndicator
                  color={colors.mutedForeground}
                  style={styles.older}
                />
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.intro}>
                <Avatar uri={peer.imageUrl} name={peerName} size={72} />
                <Text variant="heading">{peerName}</Text>
                <Text variant="small" tone="muted" style={styles.centerText}>
                  Say hi to @{peer.username}. Only the two of you can see this
                  chat.
                </Text>
              </View>
            }
            ListFooterComponent={
              convo.peerTyping ? <TypingBubble peerName={peerName} /> : null
            }
          />
          {!atBottom ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                unseen > 0
                  ? `${unseen} new ${unseen === 1 ? "message" : "messages"}. Jump to latest.`
                  : "Jump to latest"
              }
              onPress={scrollToEnd}
              style={[
                styles.jump,
                {
                  backgroundColor: unseen > 0 ? colors.primary : colors.card,
                  borderColor: colors.border,
                },
              ]}
            >
              <Icon
                name={{ ios: "arrow.down", android: "arrow_downward" }}
                size={16}
                color={
                  unseen > 0 ? colors.primaryForeground : colors.foreground
                }
              />
              {unseen > 0 ? (
                <Text
                  variant="label"
                  style={{ color: colors.primaryForeground }}
                >
                  {unseen} new
                </Text>
              ) : null}
            </Pressable>
          ) : null}
        </View>
      )}

      {state.status === "reconnecting" && meta ? (
        <View style={[styles.banner, { backgroundColor: colors.muted }]}>
          <ActivityIndicator size="small" color={colors.mutedForeground} />
          <Text variant="caption" tone="muted">
            Reconnecting
          </Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={convo.reconnectNow}
          >
            <Text variant="caption" tone="primary">
              Try now
            </Text>
          </Pressable>
        </View>
      ) : null}

      {canSend ? (
        <DmComposer
          onSend={(text) => {
            convo.send(text, replyPreview);
            setReplyTarget(null);
          }}
          onTyping={convo.setTyping}
          replyTo={composerReply}
          onCancelReply={() => setReplyTarget(null)}
          bottomInset={keyboardShown ? 0 : insets.bottom}
        />
      ) : meta ? (
        <View
          style={[
            styles.closed,
            {
              borderTopColor: colors.border,
              paddingBottom: Math.max(space.lg, insets.bottom),
            },
          ]}
        >
          <Text variant="caption" tone="muted" style={styles.centerText}>
            You can message each other again when you follow each other.
          </Text>
        </View>
      ) : null}

      <MessageMenu
        message={menuFor}
        canInteract={canSend}
        onClose={() => setMenuFor(null)}
        onReact={(m, emoji) => void react(m, emoji)}
        onReply={setReplyTarget}
        onCopy={(m) => void copy(m)}
        onUnsend={unsend}
        onReport={report}
      />
      {chatMenu.sheet}
    </KeyboardAvoidingView>
  );
}

function TypingBubble({ peerName }: { peerName: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={styles.typingRow}
      accessible
      accessibilityLabel={`${peerName} is typing`}
      accessibilityLiveRegion="polite"
    >
      <View style={[styles.typing, { backgroundColor: colors.muted }]}>
        <Text tone="muted">•••</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.lg,
    padding: space.xl,
  },
  centerText: { textAlign: "center" },
  headerTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    maxWidth: 240,
  },
  headerText: { flexShrink: 1 },
  presence: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  listContent: { paddingTop: space.md, paddingBottom: space.md },
  older: { paddingVertical: space.md },
  intro: {
    alignItems: "center",
    gap: space.sm,
    paddingVertical: space.xxl * 2,
    paddingHorizontal: space.xl,
  },
  jump: {
    position: "absolute",
    right: space.lg,
    bottom: space.md,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    minWidth: 40,
    height: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: "center",
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    paddingVertical: 6,
  },
  closed: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.md,
    paddingHorizontal: space.xl,
  },
  typingRow: {
    paddingHorizontal: space.md,
    marginTop: space.md,
    alignItems: "flex-start",
  },
  typing: {
    paddingHorizontal: 14,
    paddingVertical: space.sm,
    borderRadius: 20,
  },
});
