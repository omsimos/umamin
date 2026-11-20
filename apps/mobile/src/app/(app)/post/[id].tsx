import { FlashList } from "@shopify/flash-list";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { CommentData, CommentsResponse } from "@umamin/contracts/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bumpCommentCount, getOwnCommentLikes } from "@/components/post/cache";
import { CommentCard } from "@/components/post/comment-card";
import { PostCard } from "@/components/post/post-card";
import { usePost } from "@/components/post/queries";
import { useKeyboardVisible } from "@/components/post/use-keyboard-visible";
import {
  Avatar,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Separator,
  Text,
  useToast,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { actionError, callAction, getJson, withQuery } from "@/lib/api";
import { COMMENT_MAX_LENGTH } from "@/lib/composer";
import { haptics } from "@/lib/haptics";
import {
  flattenComments,
  overlayOwnComments,
  prependComment,
  removeComment,
} from "@/lib/post-cache";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

type CommentPages = Parameters<typeof prependComment>[0];

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const headerHeight = useHeaderHeight();
  const post = usePost(id);

  const comments = useInfiniteQuery({
    queryKey: qk.postComments(id),
    queryFn: ({ pageParam, signal }) =>
      getJson<CommentsResponse>(
        withQuery(`/api/posts/${encodeURIComponent(id)}/comments`, {
          cursor: pageParam,
        }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!post.data,
    // A like also writes this cache, so the overlay reruns when it changes.
    select: (data) => overlayOwnComments(data, getOwnCommentLikes()) ?? data,
  });
  const items = useMemo(() => flattenComments(comments.data), [comments.data]);

  const { refetch: refetchPost } = post;
  const { refetch: refetchComments } = comments;
  const { refreshing: pulling, onRefresh } = usePullToRefresh(
    useCallback(
      () => Promise.all([refetchPost(), refetchComments()]),
      [refetchPost, refetchComments],
    ),
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = comments;
  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const renderItem = useCallback(
    ({ item }: { item: CommentData }) => <CommentCard comment={item} />,
    [],
  );

  const screen = <Stack.Screen options={{ title: "Post" }} />;

  if (post.isPending) {
    return (
      <>
        {screen}
        <LoadingState />
      </>
    );
  }
  if (post.isError) {
    return (
      <>
        {screen}
        <ErrorState
          message={post.error.message}
          onRetry={() => void post.refetch()}
        />
      </>
    );
  }
  if (!post.data) {
    return (
      <>
        {screen}
        <EmptyState
          icon={{ ios: "text.bubble", android: "chat_bubble_outline" }}
          title="Post not found"
          body="This post may have been deleted."
        />
      </>
    );
  }

  let empty;
  if (comments.isPending) empty = <LoadingState />;
  else if (comments.isError)
    empty = (
      <ErrorState
        message="Couldn't load comments."
        onRetry={() => void comments.refetch()}
      />
    );
  else
    empty = (
      <EmptyState
        title="No comments yet"
        body="Be the first to start the conversation."
      />
    );

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={styles.flex}
    >
      {screen}
      <FlashList
        data={items}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View>
            <PostCard
              post={post.data}
              variant="detail"
              onDeleted={() => router.back()}
            />
            <View style={[styles.divider, { borderColor: colors.border }]}>
              <Text variant="label" tone="muted">
                Comments
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={empty}
        ListFooterComponent={
          isFetchingNextPage ? (
            <View style={styles.footer}>
              <ActivityIndicator color={colors.mutedForeground} />
            </View>
          ) : comments.isFetchNextPageError ? (
            <ErrorState
              message="Couldn't load more comments."
              onRetry={() => void fetchNextPage()}
            />
          ) : null
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={onRefresh}
            tintColor={colors.mutedForeground}
          />
        }
      />
      <CommentInput postId={post.data.id} />
    </KeyboardAvoidingView>
  );
}

/** The reply box docked under the thread, above the keyboard. */
function CommentInput({ postId }: { postId: string }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useMe();
  const [content, setContent] = useState("");
  const keyboardUp = useKeyboardVisible();

  const send = useMutation({
    mutationFn: async (text: string) => {
      const res = await callAction<{ success: true; comment?: CommentData }>(
        "createCommentAction",
        { postId, content: text },
      );
      const error = actionError(res);
      if (error) throw new Error(error);
      return (res as { comment?: CommentData }).comment;
    },
    onMutate: async (text) => {
      if (!user) return {};
      await queryClient.cancelQueries({ queryKey: qk.postComments(postId) });
      const optimistic: CommentData = {
        id: `optimistic-${Date.now()}`,
        postId,
        authorId: user.id,
        content: text.trim(),
        createdAt: new Date(),
        updatedAt: new Date(),
        likeCount: 0,
        author: user,
        isLiked: false,
      };
      queryClient.setQueryData(qk.postComments(postId), (d: CommentPages) =>
        prependComment(d, optimistic),
      );
      bumpCommentCount(queryClient, postId, 1);
      setContent("");
      return { optimisticId: optimistic.id };
    },
    onSuccess: (comment, _text, ctx) => {
      haptics.success();
      queryClient.setQueryData(qk.postComments(postId), (d: CommentPages) => {
        const without = ctx?.optimisticId
          ? removeComment(d, ctx.optimisticId)
          : d;
        return comment && user
          ? prependComment(without, {
              ...comment,
              author: user,
              isLiked: false,
            })
          : without;
      });
      toast.show("Comment posted.", "success");
    },
    onError: (err, text, ctx) => {
      if (ctx?.optimisticId) {
        const optimisticId = ctx.optimisticId;
        queryClient.setQueryData(qk.postComments(postId), (d: CommentPages) =>
          removeComment(d, optimisticId),
        );
        bumpCommentCount(queryClient, postId, -1);
      }
      // Give the text back so a retry doesn't mean retyping it.
      setContent((current) => current || text);
      haptics.error();
      toast.show(err.message || "Couldn't add comment.", "error");
    },
  });

  const canSend = content.trim().length > 0 && !send.isPending;

  return (
    <View
      style={[
        styles.inputBar,
        {
          borderColor: colors.border,
          backgroundColor: colors.background,
          paddingBottom: keyboardUp
            ? space.sm
            : Math.max(insets.bottom, space.sm),
        },
      ]}
    >
      <Avatar
        uri={user?.imageUrl}
        name={user?.displayName || user?.username}
        size={32}
      />
      <TextInput
        value={content}
        onChangeText={setContent}
        multiline
        maxLength={COMMENT_MAX_LENGTH}
        placeholder="Leave a reply..."
        placeholderTextColor={colors.mutedForeground}
        selectionColor={colors.primary}
        accessibilityLabel="Reply"
        style={[
          styles.input,
          { color: colors.foreground, backgroundColor: colors.muted },
        ]}
      />
      <IconButton
        icon={{ ios: "arrow.up.circle.fill", android: "send" }}
        accessibilityLabel="Send reply"
        color={colors.primary}
        disabled={!canSend}
        onPress={() => send.mutate(content)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  divider: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  footer: { paddingVertical: space.xl, alignItems: "center" },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    fontFamily: fonts.regular,
    fontSize: 16,
    paddingHorizontal: space.md,
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: radius.xl,
  },
});
