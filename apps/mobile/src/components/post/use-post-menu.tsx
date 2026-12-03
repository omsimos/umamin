import { useQueryClient } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import type {
  CommentData,
  CurrentUserResponse,
  FeedResponse,
  PostData,
} from "@umamin/contracts/types";
import { useCallback } from "react";
import { Alert, Share } from "react-native";
import { useReport } from "@/components/report";
import {
  useIsHiddenByCover,
  useShareImageOnDemand,
} from "@/components/share-image";
import { useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { PUBLIC_SITE_URL } from "@/lib/config";
import { applyPinToUserPosts, removeComment } from "@/lib/post-cache";
import { qk } from "@/lib/query-keys";
import { useMeUser } from "@/providers/auth";
import { type MenuAction, useActionMenu } from "./action-menu";
import { bumpCommentCount, removePostEverywhere } from "./cache";
import { PostShareCard } from "./post-share-card";
import { useAuthorActions } from "./use-author-actions";

const ICONS = {
  share: { ios: "square.and.arrow.up", android: "share" },
  image: { ios: "photo", android: "image" },
  pin: { ios: "pin", android: "keep" },
  unpin: { ios: "pin.slash", android: "keep_off" },
  trash: { ios: "trash", android: "delete" },
  mute: { ios: "speaker.slash", android: "volume_off" },
  unmute: { ios: "speaker.wave.2", android: "volume_up" },
  block: { ios: "person.crop.circle.badge.xmark", android: "person_off" },
  report: { ios: "exclamationmark.bubble", android: "flag" },
  remove: { ios: "xmark.shield", android: "remove_moderator" },
} as const satisfies Record<string, MenuAction["icon"]>;

/**
 * The ••• menu on a post: share and share as image, pin and delete for the
 * author, remove for a moderator, and mute, block and report for everyone
 * else. Same actions as apps/web post-menu.tsx. Render `sheet`, which also
 * holds the share image while it's being made.
 */
export function usePostMenu(post: PostData, onDeleted?: () => void) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const user = useMeUser();
  const authorActions = useAuthorActions();
  const menu = useActionMenu();
  const report = useReport(menu.show);
  const image = useShareImageOnDemand();
  const { share: shareImage, busy: imageBusy } = image;
  const isHiddenByCover = useIsHiddenByCover();

  const isOwn = !!user && user.id === post.author.id;
  const canModerate = !isOwn && user?.isModerator === true;

  const togglePin = useCallback(async () => {
    if (!user) return;
    const pinned = user.pinnedPostId === post.id;
    const error = actionError(
      pinned
        ? await callAction("unpinPostAction")
        : await callAction("pinPostAction", { postId: post.id }),
    );
    if (error) {
      toast.show(error, "error");
      return;
    }
    queryClient.setQueryData<CurrentUserResponse>(qk.me, (me) =>
      me?.user
        ? { ...me, user: { ...me.user, pinnedPostId: pinned ? null : post.id } }
        : me,
    );
    // Patch rather than refetch: the profile's post list is CDN-cached, so a
    // refetch would read back the old order for a few minutes.
    queryClient.setQueryData<InfiniteData<FeedResponse>>(
      qk.userPosts(user.username),
      (data) => applyPinToUserPosts(data, post.id, !pinned),
    );
    toast.show(
      pinned ? "Unpinned from your profile." : "Pinned to your profile.",
      "success",
    );
  }, [user, post.id, queryClient, toast]);

  const confirmDelete = useCallback(() => {
    const handle = `@${post.author.username}'s`;
    Alert.alert(
      canModerate ? "Remove this post?" : "Delete this post?",
      canModerate
        ? `This permanently removes ${handle} post and its comments. You're acting as a moderator.`
        : "This can't be undone. The post and its comments will be removed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: canModerate ? "Remove" : "Delete",
          style: "destructive",
          onPress: async () => {
            const error = actionError(
              await callAction("deletePostAction", { postId: post.id }),
            );
            if (error) {
              toast.show("Couldn't delete post.", "error");
              return;
            }
            removePostEverywhere(queryClient, post.id);
            if (isOwn && user?.pinnedPostId === post.id) {
              queryClient.setQueryData<CurrentUserResponse>(qk.me, (me) =>
                me?.user
                  ? { ...me, user: { ...me.user, pinnedPostId: null } }
                  : me,
              );
            }
            toast.show(
              canModerate ? "Post removed." : "Post deleted.",
              "success",
            );
            onDeleted?.();
          },
        },
      ],
    );
  }, [post, canModerate, isOwn, user, queryClient, toast, onDeleted]);

  const open = useCallback(() => {
    const actions: MenuAction[] = [
      {
        label: "Share",
        icon: ICONS.share,
        onPress: () =>
          void Share.share({ url: `${PUBLIC_SITE_URL}/post/${post.id}` }).catch(
            () => {},
          ),
      },
    ];
    // Checked as the menu opens, so a post revealed a moment ago qualifies.
    const covered = isHiddenByCover({
      label: post.moderation,
      revealKey: `post:${post.id}`,
      isOwn,
    });
    if (!covered && !imageBusy) {
      actions.push({
        label: "Share as image",
        icon: ICONS.image,
        onPress: () =>
          void shareImage(<PostShareCard post={post} />, "Share post"),
      });
    }
    if (isOwn) {
      const pinned = user?.pinnedPostId === post.id;
      actions.push(
        {
          label: pinned ? "Unpin from profile" : "Pin to profile",
          icon: pinned ? ICONS.unpin : ICONS.pin,
          onPress: () => void togglePin(),
        },
        {
          label: "Delete",
          icon: ICONS.trash,
          destructive: true,
          onPress: confirmDelete,
        },
      );
    } else if (user) {
      const author = post.author;
      const muted = authorActions.isMuted(author.username);
      actions.push(
        {
          label: `${muted ? "Unmute" : "Mute"} @${author.username}`,
          icon: muted ? ICONS.unmute : ICONS.mute,
          onPress: () => void authorActions.setMuted(author, !muted),
        },
        {
          label: `Block @${author.username}`,
          icon: ICONS.block,
          destructive: true,
          onPress: () => authorActions.block(author, onDeleted),
        },
        {
          label: "Report post",
          icon: ICONS.report,
          destructive: true,
          onPress: () => report({ kind: "post", id: post.id }),
        },
      );
      if (canModerate) {
        actions.push({
          label: "Remove post",
          icon: ICONS.remove,
          destructive: true,
          onPress: confirmDelete,
        });
      }
    }
    menu.show({ actions });
  }, [
    post,
    isOwn,
    user,
    canModerate,
    togglePin,
    confirmDelete,
    authorActions,
    report,
    menu,
    onDeleted,
    shareImage,
    imageBusy,
    isHiddenByCover,
  ]);

  return {
    open,
    sheet: (
      <>
        {menu.sheet}
        {image.host}
      </>
    ),
  };
}

/**
 * The ••• menu on a comment: delete for its author, remove for a moderator,
 * and mute, block and report for everyone else (apps/web comment-menu.tsx).
 */
export function useCommentMenu(comment: CommentData) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const user = useMeUser();
  const authorActions = useAuthorActions();
  const menu = useActionMenu();
  const report = useReport(menu.show);

  const isOwn = !!user && user.id === comment.author.id;
  const canModerate = !isOwn && user?.isModerator === true;

  const confirmDelete = useCallback(() => {
    Alert.alert(
      canModerate ? "Remove this comment?" : "Delete this comment?",
      canModerate
        ? `This permanently removes @${comment.author.username}'s comment. You're acting as a moderator.`
        : "This can't be undone. Your comment will be permanently removed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: canModerate ? "Remove" : "Delete",
          style: "destructive",
          onPress: async () => {
            const error = actionError(
              await callAction("deleteCommentAction", {
                commentId: comment.id,
              }),
            );
            if (error) {
              toast.show("Couldn't delete comment.", "error");
              return;
            }
            queryClient.setQueryData(
              qk.postComments(comment.postId),
              (data: Parameters<typeof removeComment>[0]) =>
                removeComment(data, comment.id),
            );
            bumpCommentCount(queryClient, comment.postId, -1);
            toast.show(
              canModerate ? "Comment removed." : "Comment deleted.",
              "success",
            );
          },
        },
      ],
    );
  }, [comment, canModerate, queryClient, toast]);

  const open = useCallback(() => {
    const actions: MenuAction[] = [];
    if (isOwn) {
      actions.push({
        label: "Delete",
        icon: ICONS.trash,
        destructive: true,
        onPress: confirmDelete,
      });
    } else if (user) {
      const author = comment.author;
      const muted = comment.isMuted === true;
      actions.push(
        {
          label: `${muted ? "Unmute" : "Mute"} @${author.username}`,
          icon: muted ? ICONS.unmute : ICONS.mute,
          onPress: () => void authorActions.setMuted(author, !muted),
        },
        {
          label: `Block @${author.username}`,
          icon: ICONS.block,
          destructive: true,
          onPress: () =>
            authorActions.block(author, () => {
              void queryClient.invalidateQueries({
                queryKey: qk.postComments(comment.postId),
              });
            }),
        },
        {
          label: "Report comment",
          icon: ICONS.report,
          destructive: true,
          onPress: () => report({ kind: "comment", id: comment.id }),
        },
      );
      if (canModerate) {
        actions.push({
          label: "Remove comment",
          icon: ICONS.remove,
          destructive: true,
          onPress: confirmDelete,
        });
      }
    }
    menu.show({ actions });
  }, [
    comment,
    isOwn,
    user,
    canModerate,
    confirmDelete,
    authorActions,
    report,
    menu,
    queryClient,
  ]);

  return { open, sheet: menu.sheet };
}
