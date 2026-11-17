import { FlashList } from "@shopify/flash-list";
import {
  type InfiniteData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  MessagesResponse,
  MessageThreadResponse,
} from "@umamin/contracts/types";
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ContentCover } from "@/components/content-cover";
import { Bubble } from "@/components/inbox/bubble";
import { SendButton } from "@/components/inbox/send-button";
import {
  MessageShareCard,
  OffscreenShareCard,
  useShareImage,
} from "@/components/inbox/share-image";
import { useReport } from "@/components/report";
import { useIsHiddenByCover } from "@/components/share-image";
import {
  Avatar,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Text,
  useToast,
} from "@/components/ui";
import { ApiError, actionError, callAction, getJson } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { patchMessage } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";
import {
  buildThreadTimeline,
  canReplyInThread,
  hasUnreadThread,
  type ThreadTimelineItem,
} from "@/lib/thread-timeline";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

const MAX_LENGTH = 2000;
const COUNTER_VISIBLE_AT = 1800;
// Placeholder id for the optimistic bubble; one send is in flight at most.
const OPTIMISTIC_ID = "optimistic-send";

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

type ReplyResult = {
  success: true;
  reply?: string;
  updatedAt?: string;
  entry?: {
    id: string;
    content: string;
    fromSender: boolean;
    createdAt: string;
  };
};

export default function ThreadScreen() {
  const { messageId } = useLocalSearchParams<{ messageId: string }>();
  const id = String(messageId ?? "");
  const threadKey = qk.thread(id);
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const toast = useToast();
  const report = useReport();
  const { user: me } = useMe();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState("");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const markedRef = useRef(false);
  const image = useShareImage();
  const isHiddenByCover = useIsHiddenByCover();

  const thread = useQuery({
    queryKey: threadKey,
    queryFn: ({ signal }) =>
      getJson<MessageThreadResponse>(`/api/messages/${id}/thread`, signal),
    enabled: !!id,
  });
  const data = thread.data;

  // A conversation: coming back to it should pick up the other side's reply.
  const { refetch } = thread;
  useFocusEffect(
    useCallback(() => {
      // Joins the first load instead of restarting it.
      void refetch({ cancelRefetch: false });
    }, [refetch]),
  );

  // Mark read once, and only when there's something to record (an unread
  // reply or a still-sealed message), the same rule as the website.
  useEffect(() => {
    if (!data || markedRef.current) return;
    markedRef.current = true;
    const isReceiver = data.viewerRole === "receiver";
    const ownReadAt = isReceiver
      ? data.message.receiverReadAt
      : data.message.senderReadAt;
    const needsUnseal = isReceiver && !data.message.openedAt;
    if (!needsUnseal && !hasUnreadThread(data.message.lastReplyAt, ownReadAt))
      return;

    void callAction("markThreadReadAction", { messageId: id });
    const now = new Date();
    for (const type of ["received", "sent"] as const) {
      queryClient.setQueryData<InfiniteData<MessagesResponse>>(
        qk.messages(type),
        (current) =>
          patchMessage(current, id, (m) => ({
            ...m,
            receiverReadAt: now,
            senderReadAt: now,
            openedAt: m.openedAt ?? now,
          })),
      );
    }
    void queryClient.invalidateQueries({ queryKey: qk.notificationBadge });
  }, [data, id, queryClient]);

  const send = useMutation({
    mutationFn: async (text: string) => {
      const res = await callAction<ReplyResult>("createReplyAction", {
        messageId: id,
        content: text,
      });
      const error = actionError(res);
      if (error) throw new Error(error);
      return res as ReplyResult;
    },
    // The bubble appears before the round trip; the input clears at once.
    onMutate: (text) => {
      const current =
        queryClient.getQueryData<MessageThreadResponse>(threadKey);
      // The receiver's first reply lands on the legacy column, not a row.
      const legacy =
        current?.viewerRole === "receiver" && !current.message.reply;
      if (current) {
        queryClient.setQueryData<MessageThreadResponse>(
          threadKey,
          legacy
            ? { ...current, message: { ...current.message, reply: text } }
            : {
                ...current,
                replies: [
                  ...current.replies,
                  {
                    id: OPTIMISTIC_ID,
                    content: text,
                    fromSender: current.viewerRole === "sender",
                    createdAt: new Date(),
                  },
                ],
              },
        );
      }
      setPendingKey(legacy ? "legacy-reply" : OPTIMISTIC_ID);
      setDraft("");
      return { legacy };
    },
    onSuccess: (res) => {
      haptics.light();
      queryClient.setQueryData<MessageThreadResponse>(threadKey, (current) => {
        if (!current) return current;
        if (res.entry) {
          const entry = {
            ...res.entry,
            createdAt: new Date(res.entry.createdAt),
          };
          // A focus refetch mid-flight may already carry the real row.
          const replies = current.replies.filter(
            (r) => r.id !== OPTIMISTIC_ID && r.id !== entry.id,
          );
          return { ...current, replies: [...replies, entry] };
        }
        if (res.reply) {
          return {
            ...current,
            message: { ...current.message, reply: res.reply },
          };
        }
        // A bare success means the server dropped it silently (their
        // blocked words). Match what the server stored.
        return {
          ...current,
          replies: current.replies.filter((r) => r.id !== OPTIMISTIC_ID),
        };
      });
      void queryClient.invalidateQueries({ queryKey: qk.messages("received") });
      void queryClient.invalidateQueries({ queryKey: qk.messages("sent") });
    },
    onError: (err, text, ctx) => {
      queryClient.setQueryData<MessageThreadResponse>(threadKey, (current) => {
        if (!current) return current;
        return ctx?.legacy
          ? { ...current, message: { ...current.message, reply: null } }
          : {
              ...current,
              replies: current.replies.filter((r) => r.id !== OPTIMISTIC_ID),
            };
      });
      setDraft(text);
      haptics.error();
      toast.show(err.message || "Couldn't send reply.", "error");
    },
    onSettled: () => setPendingKey(null),
  });

  const removeFromInbox = () => {
    queryClient.setQueryData<InfiniteData<MessagesResponse>>(
      qk.messages("received"),
      (current) => patchMessage(current, id, () => null),
    );
    queryClient.removeQueries({ queryKey: threadKey });
  };

  const del = useMutation({
    mutationFn: async () => {
      // deleteMessageAction takes the bare id, not an object.
      const error = actionError(await callAction("deleteMessageAction", id));
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      router.back();
      removeFromInbox();
      toast.show("Message deleted.", "success");
    },
    onError: (err) =>
      toast.show(err.message || "Couldn't delete message.", "error"),
  });

  const block = useMutation({
    mutationFn: async () => {
      const error = actionError(
        await callAction("blockMessageSenderAction", { messageId: id }),
      );
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      router.back();
      removeFromInbox();
      void queryClient.invalidateQueries({ queryKey: qk.messages("received") });
      void queryClient.invalidateQueries({ queryKey: qk.blocked });
      toast.show("Sender blocked.", "success");
    },
    onError: (err) =>
      toast.show(err.message || "Couldn't block the sender.", "error"),
  });

  const confirmDelete = () =>
    Alert.alert(
      "Delete this message?",
      "It's removed from your inbox for good. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => del.mutate() },
      ],
    );

  const confirmBlock = () =>
    Alert.alert(
      "Block the sender?",
      "If they sent this from an account, you won't get messages or replies from it again. They aren't told.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: () => block.mutate() },
      ],
    );

  const openMenu = () => {
    const reportMessage = () => report({ kind: "message", id });
    const shareImage = () => void image.share();
    // The image is drawn from the message text, so it would show what an Uma
    // cover is still hiding. Offer it once the cover is gone, as the list does.
    const canShare =
      !!data &&
      !isHiddenByCover({
        label: data.message.moderation,
        revealKey: `message:${id}`,
        isOwn: false,
        coverDrama: true,
      });
    if (Platform.OS === "ios") {
      const actions = [
        ...(canShare ? [{ label: "Share as image", run: shareImage }] : []),
        { label: "Report", run: reportMessage },
        { label: "Block sender", run: confirmBlock },
        { label: "Delete", run: confirmDelete },
      ];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [...actions.map((a) => a.label), "Cancel"],
          destructiveButtonIndex: [actions.length - 2, actions.length - 1],
          cancelButtonIndex: actions.length,
        },
        (index) => actions[index]?.run(),
      );
      return;
    }
    // Android alerts hold three buttons, so safety actions get a second step.
    Alert.alert(
      "Message",
      undefined,
      [
        ...(canShare ? [{ text: "Share as image", onPress: shareImage }] : []),
        {
          text: "Report or block",
          onPress: () =>
            Alert.alert("Report or block", undefined, [
              { text: "Cancel", style: "cancel" },
              { text: "Report", onPress: reportMessage },
              { text: "Block sender", onPress: confirmBlock },
            ]),
        },
        { text: "Delete", style: "destructive", onPress: confirmDelete },
      ],
      { cancelable: true },
    );
  };

  const isReceiver = data?.viewerRole === "receiver";
  const receiver = data?.message.receiver;
  const title = !data
    ? ""
    : isReceiver
      ? "Anonymous"
      : receiver?.displayName || `@${receiver?.username ?? ""}`;

  const screenOptions = (
    <Stack.Screen
      options={{
        title,
        headerRight: isReceiver
          ? () => (
              <IconButton
                icon={{ ios: "ellipsis.circle", android: "more_vert" }}
                accessibilityLabel="Message options"
                color={colors.foreground}
                disabled={del.isPending || block.isPending || image.busy}
                onPress={openMenu}
              />
            )
          : undefined,
      }}
    />
  );

  if (thread.isPending) {
    return (
      <>
        {screenOptions}
        <LoadingState />
      </>
    );
  }

  if (!data) {
    const gone =
      thread.error instanceof ApiError && thread.error.status === 404;
    return (
      <>
        {screenOptions}
        <ErrorState
          message={
            gone
              ? "This conversation is no longer available."
              : "Couldn't load this conversation."
          }
          onRetry={gone ? undefined : () => void thread.refetch()}
        />
      </>
    );
  }

  const items = buildThreadTimeline(data);
  const canReply = canReplyInThread(data);
  const trimmed = draft.trim();

  const submit = () => {
    if (send.isPending || !trimmed) return;
    send.mutate(trimmed);
  };

  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole={isReceiver ? undefined : "link"}
        disabled={isReceiver || !receiver}
        onPress={() =>
          receiver &&
          router.push({
            pathname: "/user/[username]",
            params: { username: receiver.username },
          })
        }
        style={styles.who}
      >
        {isReceiver ? (
          <View style={[styles.anon, { backgroundColor: colors.muted }]}>
            <Icon
              name={{ ios: "theatermasks.fill", android: "domino_mask" }}
              size={20}
              color={colors.mutedForeground}
            />
          </View>
        ) : (
          <Avatar
            uri={receiver?.imageUrl}
            name={receiver?.displayName || receiver?.username}
            size={40}
          />
        )}
        <View style={styles.flex}>
          <Text variant="label" numberOfLines={1}>
            {isReceiver
              ? "Anonymous"
              : receiver?.displayName || `@${receiver?.username}`}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {isReceiver
              ? "You don't know who this is"
              : "They don't know it's you"}
          </Text>
        </View>
      </Pressable>
      <View
        style={[
          styles.question,
          { borderColor: colors.border, backgroundColor: colors.card },
        ]}
      >
        <Text variant="caption" tone="muted">
          {isReceiver ? "You asked" : "They asked"}
        </Text>
        <Text variant="label" style={styles.center}>
          {data.message.question}
        </Text>
      </View>
    </View>
  );

  return (
    <>
      {screenOptions}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
      >
        <FlashList<ThreadTimelineItem>
          data={items}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.kind}
          ListHeaderComponent={header}
          renderItem={({ item }) =>
            item.kind === "day" ? (
              <Text variant="caption" tone="muted" style={styles.day}>
                {item.label}
              </Text>
            ) : (
              <View>
                <Bubble
                  side={item.side}
                  tight={item.tight}
                  pending={item.key === pendingKey}
                >
                  <ContentCover
                    label={item.moderation}
                    // The opening message shares the inbox card's key, so a
                    // reveal there carries over.
                    revealKey={
                      item.key === "content"
                        ? `message:${id}`
                        : `message:${id}:${item.key}`
                    }
                    isOwn={false}
                    coverDrama
                    noun="message"
                  >
                    <Text
                      selectable
                      variant="body"
                      style={{
                        color:
                          item.side === "outgoing"
                            ? colors.primaryForeground
                            : colors.foreground,
                      }}
                    >
                      {item.content}
                    </Text>
                  </ContentCover>
                </Bubble>
                {item.endsRun && item.createdAt ? (
                  <Text
                    variant="caption"
                    tone="muted"
                    style={[
                      styles.time,
                      item.side === "outgoing" ? styles.right : null,
                    ]}
                  >
                    {timeFormat.format(item.createdAt)}
                  </Text>
                ) : null}
              </View>
            )
          }
          maintainVisibleContentPosition={{
            startRenderingFromBottom: true,
            autoscrollToBottomThreshold: 0.2,
          }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        />

        <View
          style={[
            styles.composerBar,
            {
              borderTopColor: colors.border,
              backgroundColor: colors.background,
              paddingBottom: Math.max(insets.bottom, space.sm),
            },
          ]}
        >
          {canReply ? (
            <>
              <View style={styles.composer}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  maxLength={MAX_LENGTH}
                  multiline
                  placeholder={
                    isReceiver ? "Type your reply" : "Send another message"
                  }
                  accessibilityLabel="Your message"
                  placeholderTextColor={colors.mutedForeground}
                  selectionColor={colors.primary}
                  style={[
                    styles.input,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.muted,
                    },
                  ]}
                />
                <SendButton
                  disabled={!trimmed}
                  pending={send.isPending}
                  onPress={submit}
                />
              </View>
              {draft.length >= COUNTER_VISIBLE_AT ? (
                <Text variant="caption" tone="muted" style={styles.right}>
                  {MAX_LENGTH - draft.length} left
                </Text>
              ) : null}
            </>
          ) : (
            <View style={styles.locked}>
              <Icon
                name={{ ios: "lock.fill", android: "lock" }}
                size={14}
                color={colors.mutedForeground}
              />
              <Text variant="small" tone="muted" style={styles.center}>
                {isReceiver
                  ? "The sender wasn't signed in, so this can't continue."
                  : "You can send another message once they reply."}
              </Text>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>

      {isReceiver ? (
        <OffscreenShareCard shotRef={image.ref}>
          <MessageShareCard
            question={data.message.question}
            content={data.message.content}
            username={me?.username}
          />
        </OffscreenShareCard>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  right: { textAlign: "right" },
  content: { paddingHorizontal: space.lg, paddingBottom: space.md },
  header: { gap: space.lg, paddingTop: space.md, paddingBottom: space.sm },
  who: { flexDirection: "row", alignItems: "center", gap: space.md },
  anon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  question: {
    alignItems: "center",
    gap: 2,
    padding: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  day: { textAlign: "center", marginVertical: space.md },
  time: { marginTop: 2, marginHorizontal: space.xs, fontSize: 11 },
  composerBar: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 16,
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: space.md,
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: radius.xl + 6,
  },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
    paddingVertical: space.sm,
  },
});
