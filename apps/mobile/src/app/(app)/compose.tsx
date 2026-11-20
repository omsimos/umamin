import { useQueryClient } from "@tanstack/react-query";
import { hasPlusFeatures } from "@umamin/contracts/plus";
import {
  DEFAULT_POLL_DURATION,
  sanitizePollOptions,
} from "@umamin/contracts/poll";
import {
  canPostImages,
  MAX_POST_IMAGES,
  MIN_AURA_FOR_IMAGES,
} from "@umamin/contracts/post-images";
import type { StreakUpdate } from "@umamin/contracts/streak";
import {
  type CommentData,
  type PollData,
  type PostData,
  toQuotedPostData,
} from "@umamin/contracts/types";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {
  router,
  Stack,
  useLocalSearchParams,
  usePreventRemove,
} from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useComposerTopInset } from "@/components/composer-presentation";
import {
  addOwnPostEverywhere,
  bumpCommentCount,
  patchPostEverywhere,
  rememberOwnReaction,
} from "@/components/post/cache";
import { PollComposer, type PollDraft } from "@/components/post/poll-composer";
import { usePost } from "@/components/post/queries";
import { QuotedPostCard } from "@/components/post/quoted-post-card";
import { useImageAttachments } from "@/components/post/use-image-attachments";
import { useKeyboardInset } from "@/components/post/use-keyboard-visible";
import {
  StreakComposerStatus,
  useStreakToast,
} from "@/components/streak-status";
import {
  Avatar,
  Button,
  Icon,
  IconButton,
  Text,
  useToast,
} from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import {
  COMMENT_MAX_LENGTH,
  COMPOSER_HINTS,
  checkComposer,
  POST_MAX_LENGTH,
  remainingLabel,
} from "@/lib/composer";
import { haptics } from "@/lib/haptics";
import { prependComment } from "@/lib/post-cache";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

type CreatePostResult = {
  success: true;
  streakUpdate: StreakUpdate | null;
  post: PostData;
  poll: PollData | null;
};

type CreateCommentResult = { success: true; comment?: CommentData };

/**
 * The post composer, a form sheet. `?quote=<postId>` writes a quote post and
 * `?reply=<postId>` a comment on that post. Its own header row stands in for
 * the navigation bar, which Android form sheets don't draw.
 */
export default function ComposeScreen() {
  const { quote, reply } = useLocalSearchParams<{
    quote?: string;
    reply?: string;
  }>();
  const isReply = !!reply;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const topInset = useComposerTopInset();
  const keyboardUp = keyboardInset > 0;
  const queryClient = useQueryClient();
  const toast = useToast();
  const streakToast = useStreakToast();
  const { user } = useMe();

  const [content, setContent] = useState("");
  const [poll, setPoll] = useState<PollDraft | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const images = useImageAttachments();

  const target = quote ?? reply;
  const targetQuery = usePost(target);
  const quoted = quote ? (targetQuery.data ?? null) : null;

  const imagesUnlocked = canPostImages(user);
  const isPlus = hasPlusFeatures(user);
  const max = isReply ? COMMENT_MAX_LENGTH : POST_MAX_LENGTH;
  const check = checkComposer({
    content,
    images: images.counts,
    poll: poll && { options: poll.options },
  });
  const blockedByQuote = !!quote && !quoted;
  const canSend = check.ok && !sending && !blockedByQuote;
  const hint = check.ok ? null : COMPOSER_HINTS[check.reason];
  const left = remainingLabel(content, max);
  const dirty =
    content.trim().length > 0 || images.items.length > 0 || poll !== null;

  // Ask before a swipe, the back button or Cancel throws a draft away.
  usePreventRemove(dirty && !done, ({ repeat }) => {
    if (sending) return;
    Alert.alert(
      isReply ? "Discard this comment?" : "Discard this post?",
      "Your draft will be lost.",
      [
        { text: "Keep editing", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          // repeat() lifts the guard before replaying the back action;
          // dispatching the action again would only reopen this prompt.
          onPress: repeat,
        },
      ],
    );
  });

  // Leave from an effect, after the prevent-remove guard above has seen
  // `done`, so a sent draft closes without the discard prompt.
  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const pickImages = async () => {
    if (!imagesUnlocked) {
      Alert.alert(
        `Images unlock at ${MIN_AURA_FOR_IMAGES} aura`,
        `You have ${user?.points ?? 0} aura. You earn it when people like, comment on or repost your posts.`,
      );
      return;
    }
    const room = MAX_POST_IMAGES - images.items.length;
    if (room <= 0) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: room > 1,
      selectionLimit: room,
      orderedSelection: true,
      quality: 1,
    });
    if (!result.canceled) images.add(result.assets);
  };

  const togglePoll = () => {
    if (!isPlus) {
      // The server's message repeats the title and ends in a Pro pitch.
      Alert.alert(
        "Polls unlock after a year",
        "You can add polls once your account is a year old.",
      );
      return;
    }
    setPoll((p) =>
      p ? null : { options: ["", ""], duration: DEFAULT_POLL_DURATION },
    );
  };

  const sendComment = async () => {
    if (!reply || !user) return;
    const res = await callAction<CreateCommentResult>("createCommentAction", {
      postId: reply,
      content,
    });
    const error = actionError(res);
    if (error) throw new Error(error);
    const comment = (res as CreateCommentResult).comment;
    if (comment) {
      queryClient.setQueryData(
        qk.postComments(reply),
        (data: Parameters<typeof prependComment>[0]) =>
          prependComment(data, { ...comment, author: user, isLiked: false }),
      );
    }
    bumpCommentCount(queryClient, reply, 1);
    toast.show("Comment posted.", "success");
  };

  const sendPost = async () => {
    const res = await callAction<CreatePostResult>("createPostAction", {
      content,
      images: images.ready.length ? images.ready : undefined,
      poll: poll
        ? {
            options: sanitizePollOptions(poll.options),
            duration: poll.duration,
          }
        : undefined,
      quotedPostId: quoted?.id,
    });
    const error = actionError(res);
    if (error) throw new Error(error);
    const created = res as CreatePostResult;
    if (quoted) {
      // A quote counts as a repost of the quoted post, on every card of it.
      const fields = { repostCount: (quoted.repostCount ?? 0) + 1 };
      rememberOwnReaction(quoted.id, fields);
      patchPostEverywhere(queryClient, quoted.id, (p) => ({ ...p, ...fields }));
    }
    if (user && created.post) {
      // The feed reads are CDN-cached, so a refetch wouldn't have the post
      // yet. Put it in place the way the website does. The action returns
      // the bare row, so attach what the cards need.
      addOwnPostEverywhere(
        queryClient,
        {
          type: "post",
          post: {
            ...created.post,
            // The bolt on the new card shows the streak this post extended.
            author: created.streakUpdate
              ? {
                  ...user,
                  streak: created.streakUpdate.streak,
                  streakDay: created.streakUpdate.streakDay,
                }
              : user,
            quotedPost: quoted ? toQuotedPostData(quoted) : undefined,
            poll: created.poll
              ? { ...created.poll, myVoteOptionId: null }
              : undefined,
            isLiked: false,
            isReposted: false,
          },
        },
        user.username,
      );
    }
    streakToast("Post published.", created.streakUpdate);
  };

  const submit = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      if (isReply) await sendComment();
      else await sendPost();
      haptics.success();
      setDone(true);
    } catch (err) {
      haptics.error();
      toast.show(
        err instanceof Error ? err.message : "Couldn't post.",
        "error",
      );
      setSending(false);
    }
  };

  const title = isReply ? "Reply" : quote ? "Quote post" : "New post";
  const name = user?.displayName || user?.username;

  return (
    <View
      style={[
        styles.flex,
        { backgroundColor: colors.background, paddingBottom: keyboardInset },
      ]}
    >
      <Stack.Screen options={{ title, gestureEnabled: !sending }} />
      <View
        style={[
          styles.header,
          { borderColor: colors.border, paddingTop: space.md + topInset },
        ]}
      >
        <Button
          title="Cancel"
          variant="ghost"
          size="sm"
          disabled={sending}
          onPress={() => router.back()}
        />
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        <Button
          title={isReply ? "Reply" : "Post"}
          size="sm"
          loading={sending || images.counts.busy > 0}
          disabled={!canSend}
          onPress={() => void submit()}
        />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={styles.row}>
          <Avatar
            uri={user?.imageUrl}
            name={name}
            size={40}
            ring={hasPlusFeatures(user)}
          />
          <View style={styles.main}>
            {isReply ? null : <StreakComposerStatus />}
            <TextInput
              autoFocus
              multiline
              value={content}
              onChangeText={setContent}
              maxLength={max}
              placeholder={
                isReply
                  ? "Leave a reply..."
                  : quote
                    ? "Add a comment"
                    : "How's your day going?"
              }
              placeholderTextColor={colors.mutedForeground}
              selectionColor={colors.primary}
              accessibilityLabel={isReply ? "Reply" : "Post text"}
              style={[styles.input, { color: colors.foreground }]}
            />

            {images.items.length > 0 ? (
              <View style={styles.thumbs}>
                {images.items.map((item, i) => (
                  <View
                    key={item.id}
                    style={[styles.thumb, { backgroundColor: colors.muted }]}
                  >
                    <Image
                      source={{ uri: item.uri }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      accessibilityIgnoresInvertColors
                    />
                    {item.status === "working" ? (
                      <View style={styles.thumbOverlay}>
                        <ActivityIndicator color="#ffffff" />
                      </View>
                    ) : null}
                    {item.status === "failed" ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Retry image ${i + 1}. ${item.error ?? ""}`}
                        onPress={() => images.retry(item.id)}
                        style={styles.thumbOverlay}
                      >
                        <Icon
                          name={{ ios: "arrow.clockwise", android: "refresh" }}
                          size={22}
                          color="#ffffff"
                        />
                      </Pressable>
                    ) : null}
                    <IconButton
                      icon={{ ios: "xmark", android: "close" }}
                      accessibilityLabel={`Remove image ${i + 1}`}
                      // The thumbnail clips touches outside it, so the
                      // hitSlop only helps inward; 32 keeps the target
                      // near 44pt.
                      size={32}
                      color="#ffffff"
                      onPress={() => images.remove(item.id)}
                      style={styles.thumbRemove}
                    />
                  </View>
                ))}
              </View>
            ) : null}

            {poll ? (
              <PollComposer
                poll={poll}
                onChange={setPoll}
                onRemove={() => setPoll(null)}
              />
            ) : null}

            {quote ? (
              targetQuery.isPending ? (
                <ActivityIndicator color={colors.mutedForeground} />
              ) : (
                <QuotedPostCard
                  post={quoted ? toQuotedPostData(quoted) : null}
                  linked={false}
                />
              )
            ) : null}
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.toolbar,
          {
            borderColor: colors.border,
            paddingBottom: keyboardUp
              ? space.sm
              : Math.max(insets.bottom, space.sm),
          },
        ]}
      >
        {isReply ? null : (
          <>
            <IconButton
              icon={{
                ios: "photo.on.rectangle",
                android: "add_photo_alternate",
              }}
              accessibilityLabel={
                imagesUnlocked
                  ? "Add images"
                  : `Add images, unlocks at ${MIN_AURA_FOR_IMAGES} aura`
              }
              color={colors.primary}
              disabled={poll !== null || images.items.length >= MAX_POST_IMAGES}
              onPress={() => void pickImages()}
            />
            <IconButton
              icon={{ ios: "chart.bar", android: "bar_chart" }}
              accessibilityLabel={poll ? "Remove poll" : "Add a poll"}
              color={colors.primary}
              disabled={images.items.length > 0}
              onPress={togglePoll}
            />
          </>
        )}
        <Text
          variant="caption"
          tone={check.ok ? "muted" : "destructive"}
          numberOfLines={2}
          style={styles.flex}
        >
          {hint ?? ""}
        </Text>
        {left ? (
          <Text
            variant="caption"
            tone={Number(left) <= 0 ? "destructive" : "muted"}
            style={{ fontVariant: ["tabular-nums"] }}
            accessibilityLabel={`${left} characters left`}
          >
            {left}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.sm,
    paddingTop: space.md,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { padding: space.lg },
  row: { flexDirection: "row", gap: space.md },
  main: { flex: 1, gap: space.md },
  input: {
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 24,
    minHeight: 96,
    textAlignVertical: "top",
    padding: 0,
  },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  thumb: {
    width: 96,
    height: 96,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  thumbOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  thumbRemove: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
