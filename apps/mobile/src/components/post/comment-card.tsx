import { useQueryClient } from "@tanstack/react-query";
import type { CommentData } from "@umamin/contracts/types";
import { memo, useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AuthorRow } from "@/components/author-row";
import { ContentCover } from "@/components/content-cover";
import { Button, Icon, IconButton, Text, useToast } from "@/components/ui";
import { callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { patchComment } from "@/lib/post-cache";
import { qk } from "@/lib/query-keys";
import { useMeUser } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { rememberOwnCommentLike } from "./cache";
import { PostBody } from "./post-body";
import { useCommentMenu } from "./use-post-menu";
import { type ReactionState, useReactionToggle } from "./use-reaction-toggle";

type Toggled = { success: true; count?: number };

function CommentCardImpl({ comment }: { comment: CommentData }) {
  const { colors } = useTheme();
  const user = useMeUser();
  const queryClient = useQueryClient();
  const toast = useToast();
  const menu = useCommentMenu(comment);
  const pending = comment.id.startsWith("optimistic-");
  // Comments from a muted account stay in the thread as one line, so the
  // conversation around them still reads in order.
  const [showMuted, setShowMuted] = useState(false);

  const like = useReactionToggle({
    on: comment.isLiked === true,
    count: comment.likeCount ?? 0,
    request: (next) =>
      callAction<Toggled>(
        next ? "addCommentLikeAction" : "removeCommentLikeAction",
        { commentId: comment.id },
      ),
    onConfirmed: useCallback(
      (s: ReactionState) => {
        rememberOwnCommentLike(comment.id, {
          isLiked: s.on,
          likeCount: s.count,
        });
        queryClient.setQueryData(
          qk.postComments(comment.postId),
          (data: Parameters<typeof patchComment>[0]) =>
            patchComment(data, comment.id, (c) => ({
              ...c,
              isLiked: s.on,
              likeCount: s.count,
            })),
        );
      },
      [queryClient, comment.postId, comment.id],
    ),
    onError: useCallback(
      () => toast.show("Couldn't update like.", "error"),
      [toast],
    ),
  });

  if (comment.isMuted && !showMuted) {
    return (
      <View style={[styles.card, styles.muted]}>
        <Icon
          name={{ ios: "speaker.slash", android: "volume_off" }}
          size={16}
          color={colors.mutedForeground}
        />
        <Text variant="small" tone="muted" style={styles.flex}>
          Comment from a muted account
        </Text>
        <Button
          title="Show"
          variant="ghost"
          size="sm"
          onPress={() => setShowMuted(true)}
        />
      </View>
    );
  }

  return (
    <View style={[styles.card, pending && styles.pending]}>
      <AuthorRow
        author={comment.author}
        createdAt={comment.createdAt}
        avatarSize={32}
        trailing={
          pending ? null : (
            <IconButton
              icon={{ ios: "ellipsis", android: "more_horiz" }}
              accessibilityLabel="Comment options"
              size={32}
              color={colors.mutedForeground}
              onPress={menu.open}
            />
          )
        }
      />
      <View style={styles.indent}>
        <ContentCover
          label={comment.moderation}
          revealKey={`comment:${comment.id}`}
          isOwn={!!user && user.id === comment.author.id}
          noun="comment"
          target={{ kind: "comment", id: comment.id }}
        >
          <PostBody
            content={comment.content}
            plainLinks={comment.moderation === "scam"}
          />
        </ContentCover>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${like.on ? "Unlike" : "Like"} comment, ${like.count} ${like.count === 1 ? "like" : "likes"}`}
          accessibilityState={{ selected: like.on, disabled: pending }}
          disabled={pending}
          hitSlop={8}
          onPress={() => {
            if (like.toggle()) haptics.light();
          }}
          style={styles.like}
        >
          <Icon
            name={
              like.on
                ? { ios: "heart.fill", android: "favorite" }
                : { ios: "heart", android: "favorite_border" }
            }
            size={18}
            color={like.on ? colors.primary : colors.mutedForeground}
          />
          <Text
            variant="caption"
            style={{
              color: like.on ? colors.primary : colors.mutedForeground,
              fontVariant: ["tabular-nums"],
            }}
          >
            {like.count}
          </Text>
        </Pressable>
      </View>
      {menu.sheet}
    </View>
  );
}

export const CommentCard = memo(CommentCardImpl);

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.xs,
  },
  pending: { opacity: 0.6 },
  muted: { flexDirection: "row", alignItems: "center", gap: space.sm },
  flex: { flex: 1 },
  // Lines the text up with the name, past the 32px avatar and its gap.
  indent: { marginLeft: 32 + space.sm, gap: space.sm },
  like: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    alignSelf: "flex-start",
    minHeight: 28,
  },
});
