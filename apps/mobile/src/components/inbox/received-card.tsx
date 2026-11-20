import {
  type InfiniteData,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  MessagesResponse,
  MessageWithReceiver,
} from "@umamin/contracts/types";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import Animated, { Keyframe } from "react-native-reanimated";
import { ContentCover } from "@/components/content-cover";
import { useActionMenu } from "@/components/post/action-menu";
import {
  useIsHiddenByCover,
  useShareImageOnDemand,
} from "@/components/share-image";
import { Icon, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { patchMessage } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";
import { hasUnreadThread } from "@/lib/thread-timeline";
import { shortTimeAgo } from "@/lib/time";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { MessageShareCard } from "./share-image";

// The website's sealed-card titles, picked per message so a list of sealed
// messages doesn't read as one line repeated.
const SEALED_TITLES = [
  "You received an anonymous message",
  "Someone left you a note",
  "A secret is waiting for you",
  "Something came in for your eyes only",
];

function sealedTitleFor(id: string) {
  let sum = 0;
  for (let i = 0; i < id.length; i += 1) sum += id.charCodeAt(i);
  return SEALED_TITLES[sum % SEALED_TITLES.length];
}

export function agoLabel(date: Date | string | null | undefined) {
  const short = shortTimeAgo(date);
  return !short || short === "just now" ? short : `${short} ago`;
}

// Session-scoped like the website's: FlashList recycles rows, and a refetch
// in flight can carry the stale sealed row back. Without this a message the
// person already opened could seal itself again.
const revealedIds = new Set<string>();

const SHARE_IMAGE = "shareImage";

const reveal = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.94 }, { translateY: 6 }] },
  100: { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] },
}).duration(260);

export function ReceivedCard({ message }: { message: MessageWithReceiver }) {
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: me } = useMe();
  const menu = useActionMenu();
  const shareImage = useShareImageOnDemand();
  const isHiddenByCover = useIsHiddenByCover();
  // FlashList reuses this component for other messages, so per-message state
  // is keyed by id instead of living in plain useState.
  const [openedId, setOpenedId] = useState<string | null>(null);
  const justOpened = openedId === message.id;
  const sealed =
    !message.openedAt && !justOpened && !revealedIds.has(message.id);

  const setOpenedAt = (id: string, openedAt: Date | null) =>
    queryClient.setQueryData<InfiniteData<MessagesResponse>>(
      qk.messages("received"),
      (current) => patchMessage(current, id, (m) => ({ ...m, openedAt })),
    );

  const open = useMutation({
    mutationFn: (id: string) =>
      callAction<{ success: boolean; opened: boolean }>("openMessageAction", {
        messageId: id,
      }),
    onMutate: (id) => {
      revealedIds.add(id);
      setOpenedId(id);
      haptics.medium();
      setOpenedAt(id, new Date());
    },
    onSuccess: (res, id) => {
      const error = actionError(res);
      if (!error) return;
      // The server refused (rate limit, session), so a reload would seal it
      // again. Seal it now and say why.
      revealedIds.delete(id);
      setOpenedId((current) => (current === id ? null : current));
      setOpenedAt(id, null);
      toast.show(error, "error");
    },
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      // deleteMessageAction takes the bare id, not an object.
      const error = actionError(await callAction("deleteMessageAction", id));
      if (error) throw new Error(error);
      return id;
    },
    onSuccess: (id) => {
      queryClient.setQueryData<InfiniteData<MessagesResponse>>(
        qk.messages("received"),
        (current) => patchMessage(current, id, () => null),
      );
      queryClient.removeQueries({ queryKey: qk.thread(id) });
      toast.show("Message deleted.", "success");
    },
    onError: (err) =>
      toast.show(err.message || "Couldn't delete message.", "error"),
  });

  if (sealed) {
    const ago = agoLabel(message.createdAt);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open anonymous message, received ${ago}`}
        accessibilityHint="Opens the sealed message"
        onPress={() => open.mutate(message.id)}
        style={({ pressed }) => [
          styles.card,
          styles.sealed,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Icon
          name={{ ios: "envelope.fill", android: "mail" }}
          size={30}
          color={colors.primary}
        />
        <Text variant="heading" style={styles.center}>
          {sealedTitleFor(message.id)}
        </Text>
        <Text variant="small" tone="muted">
          Tap to open
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {ago}
        </Text>
      </Pressable>
    );
  }

  const confirmDelete = () =>
    Alert.alert(
      "Delete this message?",
      "It's removed from your inbox for good. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => del.mutate(message.id),
        },
      ],
    );

  const unread = hasUnreadThread(message.lastReplyAt, message.receiverReadAt);
  const hasConversation = !!message.reply || !!message.lastReplyAt;

  const openThread = () =>
    router.push({
      pathname: "/inbox/[messageId]",
      params: { messageId: message.id },
    });

  const shareAsImage = () =>
    void shareImage.share(
      <MessageShareCard
        question={message.question}
        content={message.content}
        username={me?.username}
      />,
      "Share message",
    );

  // Read as the menu opens, so a message uncovered a moment ago qualifies.
  const canShareImage = () =>
    !shareImage.busy &&
    !isHiddenByCover({
      label: message.moderation,
      revealKey: `message:${message.id}`,
      isOwn: false,
      coverDrama: true,
    });

  // The website's card has a ••• menu; a long press is the native way to
  // reach the same actions from a list row.
  const openMenu = () => {
    haptics.light();
    menu.show({
      actions: [
        {
          label: hasConversation ? "View conversation" : "Reply",
          icon: hasConversation
            ? { ios: "bubble.left.and.bubble.right", android: "forum" }
            : { ios: "arrowshape.turn.up.left", android: "reply" },
          onPress: openThread,
        },
        ...(canShareImage()
          ? [
              {
                label: "Share as image",
                icon: { ios: "photo", android: "image" } as const,
                onPress: shareAsImage,
              },
            ]
          : []),
        {
          label: "Delete",
          icon: { ios: "trash", android: "delete" },
          destructive: true,
          onPress: confirmDelete,
        },
      ],
    });
  };

  return (
    <Animated.View entering={justOpened ? reveal : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens the conversation"
        accessibilityActions={[{ name: SHARE_IMAGE, label: "Share as image" }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName !== SHARE_IMAGE) return;
          if (canShareImage()) shareAsImage();
          else toast.show("Show the message first to share it as an image.");
        }}
        onLongPress={openMenu}
        onPress={openThread}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text variant="heading" style={styles.center}>
          {message.question}
        </Text>
        <ContentCover
          label={message.moderation}
          revealKey={`message:${message.id}`}
          isOwn={false}
          coverDrama
          noun="message"
        >
          <View style={[styles.body, { backgroundColor: colors.muted }]}>
            <Text variant="body">{message.content}</Text>
          </View>
        </ContentCover>
        <View style={styles.footer}>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {agoLabel(message.createdAt)}
          </Text>
          <View style={styles.thread}>
            <Icon
              name={{
                ios: hasConversation
                  ? "bubble.left.and.bubble.right"
                  : "arrowshape.turn.up.left",
                android: hasConversation ? "forum" : "reply",
              }}
              size={14}
              color={colors.mutedForeground}
            />
            <Text variant="caption" tone="muted">
              {hasConversation ? "View conversation" : "Reply"}
            </Text>
            {unread ? (
              <View
                accessibilityLabel="New reply"
                style={[styles.dot, { backgroundColor: colors.primary }]}
              />
            ) : null}
          </View>
        </View>
      </Pressable>
      {menu.sheet}
      {shareImage.host}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sealed: {
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
  },
  center: { textAlign: "center" },
  body: { padding: space.md, borderRadius: radius.lg },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  thread: { flexDirection: "row", alignItems: "center", gap: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
