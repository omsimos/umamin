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

// The feed, profile and post reads are CDN-cached for a few minutes, so a
// refetch soon after your own change (a pull, or a tab switch once the data
// is 30s old) reads back the old state: your new post missing, a like count
// back at zero, a deleted post back in place. These are your recent changes,
// re-applied over whatever a fetch returns until the cache has caught up.
export const OWN_CHANGE_TTL_MS = 5 * 60_000;

export type ReactionFields = Partial<
  Pick<PostData, "isLiked" | "likeCount" | "isReposted" | "repostCount">
>;

export type OwnChanges = {
  // Absolute values, never deltas, so applying them twice is harmless.
  reactions: Record<string, { at: number; fields: ReactionFields }>;
  // Newest first.
  created: { at: number; item: FeedItem }[];
  deleted: Record<string, number>;
};

export function emptyOwnChanges(): OwnChanges {
  return { reactions: {}, created: [], deleted: {} };
}

/** Drops changes old enough that the server's cache already shows them. */
export function pruneOwnChanges(changes: OwnChanges, now: number): OwnChanges {
  const fresh = (at: number) => now - at < OWN_CHANGE_TTL_MS;
  return {
    reactions: Object.fromEntries(
      Object.entries(changes.reactions).filter(([, r]) => fresh(r.at)),
    ),
    created: changes.created.filter((c) => fresh(c.at)),
    deleted: Object.fromEntries(
      Object.entries(changes.deleted).filter(([, at]) => fresh(at)),
    ),
  };
}

export function rememberReaction(
  changes: OwnChanges,
  postId: string,
  fields: ReactionFields,
  now: number,
): OwnChanges {
  const prev = changes.reactions[postId]?.fields;
  return {
    ...changes,
    reactions: {
      ...changes.reactions,
      [postId]: { at: now, fields: { ...prev, ...fields } },
    },
  };
}

function withReaction(post: PostData, fields: ReactionFields): PostData {
  const keys = Object.keys(fields) as (keyof ReactionFields)[];
  if (keys.every((k) => post[k] === fields[k])) return post;
  return { ...post, ...fields };
}

/** One post (the post screen's read) with your recent changes on top. */
export function overlayOwnPost<T extends PostData | null | undefined>(
  post: T,
  changes: OwnChanges,
): T | null {
  if (!post) return post;
  if (changes.deleted[post.id] !== undefined) return null;
  const reaction = changes.reactions[post.id];
  return (reaction ? withReaction(post, reaction.fields) : post) as T;
}

/**
 * A list of posts with your recent changes on top. `withCreated` puts your
 * new posts that the fetch doesn't have yet at the top (below a pinned post),
 * for the lists they belong in: Hot, Latest and your own profile.
 */
export function overlayOwnFeed(
  data: FeedPages,
  changes: OwnChanges,
  withCreated: boolean,
): FeedPages {
  if (!data) return data;
  const out = mapFeedItems(data, (item) => {
    if (changes.deleted[item.post.id] !== undefined) return null;
    const reaction = changes.reactions[item.post.id];
    if (!reaction) return item;
    const post = withReaction(item.post, reaction.fields);
    return post === item.post ? item : { ...item, post };
  });
  if (!withCreated || !out || out.pages.length === 0) return out;
  const present = new Set(flattenFeed(out).map((item) => item.post.id));
  const missing = changes.created
    .map((c) => c.item)
    .filter((item) => !present.has(item.post.id))
    .filter((item) => changes.deleted[item.post.id] === undefined);
  if (missing.length === 0) return out;
  const [first, ...rest] = out.pages;
  let at = 0;
  while (at < first.data.length && first.data[at].post.isPinned) at += 1;
  const items = [...first.data];
  items.splice(at, 0, ...missing);
  return { ...out, pages: [{ ...first, data: items }, ...rest] };
}

/**
 * A post's comments with your recent comment likes on top. Comment likes use
 * their own store, keyed by comment id, with the same absolute fields.
 */
export function overlayOwnComments(
  data: CommentPages,
  changes: OwnChanges,
): CommentPages {
  if (!data || Object.keys(changes.reactions).length === 0) return data;
  return mapComments(data, (comment) => {
    const reaction = changes.reactions[comment.id];
    if (!reaction) return comment;
    const { isLiked, likeCount } = reaction.fields;
    const next = {
      ...comment,
      ...(isLiked === undefined ? {} : { isLiked }),
      ...(likeCount === undefined ? {} : { likeCount }),
    };
    return next.isLiked === comment.isLiked &&
      next.likeCount === comment.likeCount
      ? comment
      : next;
  });
}

/** Which cached lists a new post of yours belongs at the top of. */
export function listShowsOwnNewPosts(
  queryKey: readonly unknown[],
  username: string | undefined,
): boolean {
  const [root, second, third] = queryKey;
  if (root === "feed") return second === "hot" || second === "latest";
  return (
    root === "user" && third === "posts" && !!username && second === username
  );
}

/**
 * The signed-in account's OwnChanges. `reset` must run on every sign-in and
 * sign-out, or one account's posts and likes would show in the next one's
 * feed.
 */
export function createOwnChangesStore(now: () => number = Date.now) {
  let changes = emptyOwnChanges();
  return {
    get(): OwnChanges {
      changes = pruneOwnChanges(changes, now());
      return changes;
    },
    reaction(postId: string, fields: ReactionFields) {
      changes = rememberReaction(this.get(), postId, fields, now());
    },
    created(item: FeedItem) {
      const current = this.get();
      changes = {
        ...current,
        created: [{ at: now(), item }, ...current.created],
      };
    },
    deleted(postId: string) {
      const current = this.get();
      changes = {
        ...current,
        deleted: { ...current.deleted, [postId]: now() },
      };
    },
    reset() {
      changes = emptyOwnChanges();
    },
  };
}
