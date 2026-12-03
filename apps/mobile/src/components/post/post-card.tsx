import { useQueryClient } from "@tanstack/react-query";
import type { PostData, RepostData } from "@umamin/contracts/types";
import { router } from "expo-router";
import { memo, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AuthorRow } from "@/components/author-row";
import { ContentCover } from "@/components/content-cover";
import {
  Icon,
  type IconName,
  IconButton,
  Text,
  useToast,
} from "@/components/ui";
import { callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { shortTimeAgo } from "@/lib/time";
import { useMeUser } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { useActionMenu } from "./action-menu";
import { patchPostEverywhere, rememberOwnReaction } from "./cache";
import { PollCard } from "./poll-card";
import { PostBody } from "./post-body";
import { PostImages } from "./post-images";
import { QuotedPostCard } from "./quoted-post-card";
import { usePostMenu } from "./use-post-menu";
import { type ReactionState, useReactionToggle } from "./use-reaction-toggle";

// What the like and repost actions answer; `count` comes with a no-op.
type Toggled = { success: true; count?: number };

type Props = {
  post: PostData;
  // Set when this row is someone's plain repost of the post.
  repost?: RepostData;
  // "detail" is the post screen's own card: no tap-through, larger text.
  variant?: "feed" | "detail";
  // Called after the post is deleted or its author blocked from the menu.
  onDeleted?: () => void;
};

function PostCardImpl({ post, repost, variant = "feed", onDeleted }: Props) {
  const { colors } = useTheme();
  const user = useMeUser();
  const queryClient = useQueryClient();
  const toast = useToast();
  const menu = usePostMenu(post, onDeleted);
  const repostMenu = useActionMenu();
  const isDetail = variant === "detail";

  const like = useReactionToggle({
    on: post.isLiked === true,
    count: post.likeCount ?? 0,
    request: (next) =>
      callAction<Toggled>(next ? "addLikeAction" : "removeLikeAction", {
        postId: post.id,
      }),
    onConfirmed: useCallback(
      (s: ReactionState) => {
        const fields = { isLiked: s.on, likeCount: s.count };
        rememberOwnReaction(post.id, fields);
        patchPostEverywhere(queryClient, post.id, (p) => ({ ...p, ...fields }));
      },
      [queryClient, post.id],
    ),
    onError: useCallback(
      () => toast.show("Couldn't update like.", "error"),
      [toast],
    ),
  });

  const reshare = useReactionToggle({
    on: post.isReposted === true,
    count: post.repostCount ?? 0,
    request: (next) =>
      callAction<Toggled>(next ? "addRepostAction" : "removeRepostAction", {
        postId: post.id,
      }),
    onConfirmed: useCallback(
      (s: ReactionState, noop: boolean) => {
        const fields = { isReposted: s.on, repostCount: s.count };
        rememberOwnReaction(post.id, fields);
        patchPostEverywhere(queryClient, post.id, (p) => ({ ...p, ...fields }));
        if (!s.on) toast.show("Repost removed.", "success");
        else if (noop) toast.show("Already reposted.");
        else toast.show("Reposted.", "success");
      },
      [queryClient, post.id, toast],
    ),
    onError: useCallback(
      () => toast.show("Couldn't update repost.", "error"),
      [toast],
    ),
  });

  const openPost = () => {
    queryClient.setQueryData(
      qk.post(post.id),
      (cached: PostData | undefined) => cached ?? post,
    );
    router.push({ pathname: "/post/[id]", params: { id: post.id } });
  };

  const openRepostMenu = () =>
    repostMenu.show({
      actions: [
        {
          label: reshare.on ? "Remove repost" : "Repost",
          icon: { ios: "arrow.2.squarepath", android: "repeat" },
          destructive: reshare.on,
          onPress: () => {
            haptics.light();
            reshare.toggle();
          },
        },
        {
          label: "Quote",
          icon: { ios: "quote.bubble", android: "format_quote" },
          onPress: () => {
            queryClient.setQueryData(qk.post(post.id), post);
            router.push({ pathname: "/compose", params: { quote: post.id } });
          },
        },
      ],
    });

  const body = (
    <View style={styles.card}>
      {repost ? (
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            router.push({
              pathname: "/user/[username]",
              params: { username: repost.user.username },
            })
          }
          style={styles.marker}
        >
          <Icon
            name={{ ios: "arrow.2.squarepath", android: "repeat" }}
            size={14}
            color={colors.mutedForeground}
          />
          <Text variant="caption" tone="muted" numberOfLines={1}>
            @{repost.user.username} reposted · {shortTimeAgo(repost.createdAt)}
          </Text>
        </Pressable>
      ) : null}
      {post.isPinned ? (
        <View style={styles.marker}>
          <Icon
            name={{ ios: "pin.fill", android: "keep" }}
            size={14}
            color={colors.mutedForeground}
          />
          <Text variant="caption" tone="muted">
            Pinned
          </Text>
        </View>
      ) : null}

      <AuthorRow
        author={post.author}
        createdAt={post.createdAt}
        trailing={
          <IconButton
            icon={{ ios: "ellipsis", android: "more_horiz" }}
            accessibilityLabel="Post options"
            size={32}
            color={colors.mutedForeground}
            onPress={menu.open}
          />
        }
      />

      <ContentCover
        label={post.moderation}
        revealKey={`post:${post.id}`}
        isOwn={!!user && user.id === post.author.id}
        target={{ kind: "post", id: post.id }}
      >
        <View style={styles.content}>
          <PostBody
            content={post.content}
            plainLinks={post.moderation === "scam"}
            style={isDetail ? styles.detailText : undefined}
          />
          {post.poll ? <PollCard postId={post.id} poll={post.poll} /> : null}
          {post.images?.length ? <PostImages images={post.images} /> : null}
          {post.quotedPostId ? (
            <QuotedPostCard post={post.quotedPost ?? null} />
          ) : null}
        </View>
      </ContentCover>

      <View style={styles.actions}>
        <Action
          icon={
            like.on
              ? { ios: "heart.fill", android: "favorite" }
              : { ios: "heart", android: "favorite_border" }
          }
          color={like.on ? colors.primary : colors.mutedForeground}
          count={like.count}
          label={`${like.on ? "Unlike" : "Like"} post, ${like.count} ${like.count === 1 ? "like" : "likes"}`}
          selected={like.on}
          onPress={() => {
            if (like.toggle()) haptics.light();
          }}
        />
        <Action
          icon={{ ios: "bubble.right", android: "chat_bubble_outline" }}
          color={colors.mutedForeground}
          count={post.commentCount ?? 0}
          label={`${post.commentCount ?? 0} ${post.commentCount === 1 ? "comment" : "comments"}`}
          onPress={isDetail ? undefined : openPost}
        />
        <Action
          icon={{ ios: "arrow.2.squarepath", android: "repeat" }}
          color={reshare.on ? colors.primary : colors.mutedForeground}
          count={reshare.count}
          label={`Repost options, ${reshare.count} ${reshare.count === 1 ? "repost" : "reposts"}`}
          selected={reshare.on}
          onPress={openRepostMenu}
        />
      </View>
      {menu.sheet}
      {repostMenu.sheet}
    </View>
  );

  if (isDetail) return body;

  return (
    <Pressable
      accessibilityHint="Opens the post"
      onPress={openPost}
      style={({ pressed }) => pressed && { backgroundColor: colors.muted }}
    >
      {body}
    </Pressable>
  );
}

function Action({
  icon,
  color,
  count,
  label,
  selected,
  onPress,
}: {
  icon: IconName;
  color: string;
  count: number;
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected, disabled: !onPress }}
      disabled={!onPress}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon name={icon} size={20} color={color} />
      <Text variant="small" style={{ color, fontVariant: ["tabular-nums"] }}>
        {count}
      </Text>
    </Pressable>
  );
}

// A like on one post patches the cached feed with new objects for that post
// only, so memo keeps every other row from re-rendering.
export const PostCard = memo(PostCardImpl);

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.sm,
  },
  marker: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    marginLeft: space.xl,
  },
  content: { gap: space.md },
  detailText: { fontSize: 17, lineHeight: 24 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xl,
    paddingTop: space.xs,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    minHeight: 32,
    minWidth: 48,
  },
});
