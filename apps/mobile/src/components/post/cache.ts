import type { InfiniteData, Query, QueryClient } from "@tanstack/react-query";
import type {
  CommentsResponse,
  FeedItem,
  FeedResponse,
  PostData,
  PostResponse,
} from "@umamin/contracts/types";
import {
  emptyOwnChanges,
  type OwnChanges,
  listShowsOwnNewPosts,
  overlayOwnFeed,
  patchPostInFeed,
  pruneOwnChanges,
  type ReactionFields,
  rememberReaction,
  removeAuthorFromFeed,
  removePostFromFeed,
} from "@/lib/post-cache";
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

let ownChanges = emptyOwnChanges();

/** Your recent likes, reposts, posts and deletes (see OwnChanges). */
export function getOwnChanges(): OwnChanges {
  ownChanges = pruneOwnChanges(ownChanges, Date.now());
  return ownChanges;
}

/** Records a confirmed like or repost so a stale refetch can't undo it. */
export function rememberOwnReaction(postId: string, fields: ReactionFields) {
  ownChanges = rememberReaction(getOwnChanges(), postId, fields, Date.now());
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
  const changes = getOwnChanges();
  ownChanges = {
    ...changes,
    created: [{ at: Date.now(), item }, ...changes.created],
  };
  for (const [queryKey] of queryClient.getQueriesData<
    InfiniteData<FeedResponse>
  >({ predicate: isPostList })) {
    if (!listShowsOwnNewPosts(queryKey, username)) continue;
    queryClient.setQueryData<InfiniteData<FeedResponse>>(queryKey, (data) =>
      overlayOwnFeed(data, ownChanges, true),
    );
  }
}

export function removePostEverywhere(queryClient: QueryClient, postId: string) {
  const changes = getOwnChanges();
  ownChanges = {
    ...changes,
    deleted: { ...changes.deleted, [postId]: Date.now() },
  };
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
