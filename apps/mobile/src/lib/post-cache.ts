import type { InfiniteData } from "@tanstack/react-query";
import type {
  CommentData,
  CommentsResponse,
  FeedItem,
  FeedResponse,
  PostData,
} from "@umamin/contracts/types";

// Pure patchers for the cached feed, post and comment pages, so a like or a
// delete on one screen shows on every screen without a refetch (the read
// routes are CDN-cached, so a refetch can read back the old state). Each
// returns the same reference when nothing changed, which keeps unchanged
// rows from re-rendering.

type FeedPages = InfiniteData<FeedResponse> | undefined;
type CommentPages = InfiniteData<CommentsResponse> | undefined;

export function feedItemKey(item: FeedItem): string {
  return item.type === "post"
    ? `post:${item.post.id}`
    : `repost:${item.repost.id}`;
}

/** Every loaded item once, in order. Pages can overlap when the feed moves. */
export function flattenFeed(data: FeedPages): FeedItem[] {
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  for (const page of data?.pages ?? []) {
    for (const item of page.data) {
      const key = feedItemKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }
  return items;
}

function mapFeedItems(
  data: FeedPages,
  fn: (item: FeedItem) => FeedItem | null,
): FeedPages {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    let pageChanged = false;
    const next: FeedItem[] = [];
    for (const item of page.data) {
      const mapped = fn(item);
      if (mapped !== item) pageChanged = true;
      if (mapped) next.push(mapped);
    }
    if (!pageChanged) return page;
    changed = true;
    return { ...page, data: next };
  });
  return changed ? { ...data, pages } : data;
}

/** Patches one post wherever it appears: as a post and inside reposts of it. */
export function patchPostInFeed(
  data: FeedPages,
  postId: string,
  fn: (post: PostData) => PostData,
): FeedPages {
  return mapFeedItems(data, (item) =>
    item.post.id === postId ? { ...item, post: fn(item.post) } : item,
  );
}

/**
 * Drops a deleted post and its reposts. Quotes of it stay, with the embed
 * turned into the "unavailable" husk the server sends for a deleted post.
 */
export function removePostFromFeed(data: FeedPages, postId: string): FeedPages {
  return mapFeedItems(data, (item) => {
    if (item.post.id === postId) return null;
    if (item.post.quotedPostId === postId && item.post.quotedPost) {
      return { ...item, post: { ...item.post, quotedPost: null } };
    }
    return item;
  });
}

/** Drops everything by one author, after a block or mute. */
export function removeAuthorFromFeed(
  data: FeedPages,
  authorId: string,
): FeedPages {
  return mapFeedItems(data, (item) =>
    item.post.author.id === authorId ||
    (item.type === "repost" && item.repost.user.id === authorId)
      ? null
      : item,
  );
}

/**
 * Moves the pinned post to the top of a profile's post list and clears the
 * marker from the previous pin, like the website's pin menu. The previous pin
 * stays where it is until the next refetch puts it back in date order.
 */
export function applyPinToUserPosts(
  data: FeedPages,
  postId: string,
  pinned: boolean,
): FeedPages {
  if (!data) return data;
  let pinnedItem: FeedItem | undefined;
  const cleared = mapFeedItems(data, (item) => {
    if (item.type !== "post") return item;
    if (item.post.id === postId) {
      const updated: FeedItem = {
        ...item,
        post: { ...item.post, isPinned: pinned },
      };
      if (pinned) {
        pinnedItem = updated;
        return null;
      }
      return updated;
    }
    return item.post.isPinned
      ? { ...item, post: { ...item.post, isPinned: false } }
      : item;
  });
  if (!cleared || !pinnedItem) return cleared;
  const [first, ...rest] = cleared.pages;
  if (!first) return cleared;
  return {
    ...cleared,
    pages: [{ ...first, data: [pinnedItem, ...first.data] }, ...rest],
  };
}

function mapComments(
  data: CommentPages,
  fn: (comment: CommentData) => CommentData | null,
): CommentPages {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    let pageChanged = false;
    const next: CommentData[] = [];
    for (const comment of page.data) {
      const mapped = fn(comment);
      if (mapped !== comment) pageChanged = true;
      if (mapped) next.push(mapped);
    }
    if (!pageChanged) return page;
    changed = true;
    return { ...page, data: next };
  });
  return changed ? { ...data, pages } : data;
}

export function patchComment(
  data: CommentPages,
  commentId: string,
  fn: (comment: CommentData) => CommentData,
): CommentPages {
  return mapComments(data, (c) => (c.id === commentId ? fn(c) : c));
}

export function removeComment(
  data: CommentPages,
  commentId: string,
): CommentPages {
  return mapComments(data, (c) => (c.id === commentId ? null : c));
}

/** Puts a new comment at the top of the first page. */
export function prependComment(
  data: CommentPages,
  comment: CommentData,
): CommentPages {
  if (!data || data.pages.length === 0) {
    return {
      pages: [{ data: [comment], nextCursor: null }],
      pageParams: [null],
    };
  }
  const [first, ...rest] = data.pages;
  return {
    ...data,
    pages: [{ ...first, data: [comment, ...first.data] }, ...rest],
  };
}

export function flattenComments(data: CommentPages): CommentData[] {
  const seen = new Set<string>();
  const out: CommentData[] = [];
  for (const page of data?.pages ?? []) {
    for (const c of page.data) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
  }
  return out;
}
