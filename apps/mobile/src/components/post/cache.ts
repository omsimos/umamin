import type { InfiniteData, Query, QueryClient } from "@tanstack/react-query";
import type {
  CommentsResponse,
  FeedItem,
  FeedResponse,
  PostData,
  PostResponse,
} from "@umamin/contracts/types";
import {
  createOwnChangesStore,
  listShowsOwnNewPosts,
  type OwnChanges,
  overlayOwnFeed,
  patchPostInFeed,
  type ReactionFields,
  removeAuthorFromFeed,
  removePostFromFeed,
} from "@/lib/post-cache";
import { onUserStateReset } from "@/lib/query-client";
import { qk } from "@/lib/query-keys";

// Every cached list of FeedItems: the feed per sort (qk.feed) and each
// profile's posts (qk.userPosts).
function isPostList(query: Query) {
  const [root, , leaf] = query.queryKey;
  return root === "feed" || (root === "user" && leaf === "posts");
}

/** Applies a patch to one post in every list and in its detail entry. */
export function patchPostEverywhere(
  queryClient: QueryClient,
  postId: string,
  fn: (post: PostData) => PostData,
) {
  queryClient.setQueriesData<InfiniteData<FeedResponse>>(
    { predicate: isPostList },
    (data) => patchPostInFeed(data, postId, fn),
  );
  queryClient.setQueryData<PostResponse>(qk.post(postId), (post) =>
    post ? fn(post) : post,
  );
}

// Module-level so every screen shares it; wiped with the rest of the
// account's state when the session changes.
const ownChanges = createOwnChangesStore();
onUserStateReset(() => ownChanges.reset());

/** Your recent likes, reposts, posts and deletes (see OwnChanges). */
export function getOwnChanges(): OwnChanges {
  return ownChanges.get();
}

/** Records a confirmed like or repost so a stale refetch can't undo it. */
export function rememberOwnReaction(postId: string, fields: ReactionFields) {
  ownChanges.reaction(postId, fields);
}

// Comment likes, kept apart from posts so the two id spaces never mix.
const ownCommentLikes = createOwnChangesStore();
onUserStateReset(() => ownCommentLikes.reset());

/** Your recent comment likes (see overlayOwnComments). */
export function getOwnCommentLikes(): OwnChanges {
  return ownCommentLikes.get();
}

/** Records a confirmed comment like so a stale refetch can't undo it. */
export function rememberOwnCommentLike(
  commentId: string,
  fields: { isLiked: boolean; likeCount: number },
) {
  ownCommentLikes.reaction(commentId, fields);
}

/**
 * Puts a post you just published at the top of Hot, Latest and your profile,
 * and keeps it there until the CDN-cached reads include it.
 */
export function addOwnPostEverywhere(
  queryClient: QueryClient,
  item: FeedItem,
  username: string,
) {
  ownChanges.created(item);
  const changes = ownChanges.get();
  for (const [queryKey] of queryClient.getQueriesData<
    InfiniteData<FeedResponse>
  >({ predicate: isPostList })) {
    if (!listShowsOwnNewPosts(queryKey, username)) continue;
    queryClient.setQueryData<InfiniteData<FeedResponse>>(queryKey, (data) =>
      overlayOwnFeed(data, changes, true),
    );
  }
}

export function removePostEverywhere(queryClient: QueryClient, postId: string) {
  ownChanges.deleted(postId);
  queryClient.setQueriesData<InfiniteData<FeedResponse>>(
    { predicate: isPostList },
    (data) => removePostFromFeed(data, postId),
  );
  queryClient.setQueryData<PostResponse>(qk.post(postId), null);
  queryClient.removeQueries({ queryKey: qk.postComments(postId) });
}

/**
 * After a block or mute: drop the author's posts from loaded lists right
 * away, then refetch so the server's overlay settles everything else (their
 * comments, notes, reposts on other pages).
 */
export function dropAuthorEverywhere(
  queryClient: QueryClient,
  authorId: string,
) {
  queryClient.setQueriesData<InfiniteData<FeedResponse>>(
    { predicate: isPostList },
    (data) => removeAuthorFromFeed(data, authorId),
  );
  void queryClient.invalidateQueries({ predicate: isPostList });
  void queryClient.invalidateQueries({
    predicate: (q) => q.queryKey[0] === "post",
  });
  void queryClient.invalidateQueries({ queryKey: qk.notes });
}

export function bumpCommentCount(
  queryClient: QueryClient,
  postId: string,
  delta: number,
) {
  patchPostEverywhere(queryClient, postId, (post) => ({
    ...post,
    commentCount: Math.max(0, (post.commentCount ?? 0) + delta),
  }));
}

export type CommentPages = InfiniteData<CommentsResponse>;
