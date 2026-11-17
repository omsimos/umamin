import type { InfiniteData, Query, QueryClient } from "@tanstack/react-query";
import type {
  CommentsResponse,
  FeedResponse,
  PostData,
  PostResponse,
} from "@umamin/contracts/types";
import {
  patchPostInFeed,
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

export function removePostEverywhere(queryClient: QueryClient, postId: string) {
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
