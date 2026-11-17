import type { InfiniteData } from "@tanstack/react-query";
import type {
  CommentData,
  CommentsResponse,
  FeedItem,
  FeedResponse,
  PostData,
} from "@umamin/contracts/types";
import { describe, expect, it } from "vitest";
import {
  applyPinToUserPosts,
  flattenFeed,
  patchComment,
  patchPostInFeed,
  prependComment,
  removeAuthorFromFeed,
  removeComment,
  removePostFromFeed,
} from "./post-cache";

const author = (id: string) =>
  ({ id, username: id }) as unknown as PostData["author"];

const post = (id: string, extra: Partial<PostData> = {}): PostData =>
  ({
    id,
    content: id,
    likeCount: 0,
    author: author("a"),
    quotedPostId: null,
    ...extra,
  }) as PostData;

const feed = (...pages: FeedItem[][]): InfiniteData<FeedResponse> => ({
  pages: pages.map((data) => ({ data, nextCursor: null })),
  pageParams: pages.map(() => null),
});

const repostOf = (p: PostData, id: string, by = "r"): FeedItem => ({
  type: "repost",
  post: p,
  repost: {
    id,
    postId: p.id,
    createdAt: new Date(0),
    user: author(by),
  },
});

describe("flattenFeed", () => {
  it("drops items repeated across pages", () => {
    const a: FeedItem = { type: "post", post: post("a") };
    const b: FeedItem = { type: "post", post: post("b") };
    expect(flattenFeed(feed([a, b], [b])).map((i) => i.post.id)).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("patchPostInFeed", () => {
  it("patches the post and every repost of it, and leaves others alone", () => {
    const target = post("t");
    const other: FeedItem = { type: "post", post: post("o") };
    const data = feed([
      { type: "post", post: target },
      other,
      repostOf(target, "r1"),
    ]);
    const next = patchPostInFeed(data, "t", (p) => ({ ...p, likeCount: 5 }));
    const items = next?.pages[0].data ?? [];
    expect(items[0].post.likeCount).toBe(5);
    expect(items[2].post.likeCount).toBe(5);
    expect(items[1]).toBe(other);
  });

  it("returns the same reference when the post isn't loaded", () => {
    const data = feed([{ type: "post", post: post("a") }]);
    expect(patchPostInFeed(data, "zzz", (p) => p)).toBe(data);
  });
});

describe("removePostFromFeed", () => {
  it("drops the post and its reposts and blanks quotes of it", () => {
    const gone = post("gone");
    const quote = post("q", {
      quotedPostId: "gone",
      quotedPost: { ...gone } as PostData["quotedPost"],
    });
    const data = feed([
      { type: "post", post: gone },
      repostOf(gone, "r1"),
      { type: "post", post: quote },
    ]);
    const items = removePostFromFeed(data, "gone")?.pages[0].data ?? [];
    expect(items.map((i) => i.post.id)).toEqual(["q"]);
    expect(items[0].post.quotedPost).toBeNull();
  });
});

describe("removeAuthorFromFeed", () => {
  it("drops the author's posts and the reposts they made", () => {
    const mine = post("m", { author: author("x") });
    const theirs = post("t");
    const data = feed([
      { type: "post", post: mine },
      repostOf(theirs, "r1", "x"),
      { type: "post", post: theirs },
    ]);
    const items = removeAuthorFromFeed(data, "x")?.pages[0].data ?? [];
    expect(items.map((i) => i.post.id)).toEqual(["t"]);
  });
});

describe("applyPinToUserPosts", () => {
  it("moves the new pin to the top and clears the old one", () => {
    const old = post("old", { isPinned: true });
    const data = feed(
      [
        { type: "post", post: old },
        { type: "post", post: post("x") },
      ],
      [{ type: "post", post: post("new") }],
    );
    const next = applyPinToUserPosts(data, "new", true);
    const first = next?.pages[0].data ?? [];
    expect(first.map((i) => [i.post.id, !!i.post.isPinned])).toEqual([
      ["new", true],
      ["old", false],
      ["x", false],
    ]);
    expect(next?.pages[1].data).toEqual([]);
  });

  it("unpins in place", () => {
    const data = feed([{ type: "post", post: post("p", { isPinned: true }) }]);
    const next = applyPinToUserPosts(data, "p", false);
    expect(next?.pages[0].data[0].post.isPinned).toBe(false);
  });
});

describe("comment pages", () => {
  const c = (id: string) => ({ id, likeCount: 0 }) as CommentData;
  const pages = (...p: CommentData[][]): InfiniteData<CommentsResponse> => ({
    pages: p.map((data) => ({ data, nextCursor: null })),
    pageParams: p.map(() => null),
  });

  it("patches and removes one comment", () => {
    const data = pages([c("a"), c("b")]);
    expect(
      patchComment(data, "b", (x) => ({ ...x, likeCount: 2 }))?.pages[0].data[1]
        .likeCount,
    ).toBe(2);
    expect(removeComment(data, "a")?.pages[0].data.map((x) => x.id)).toEqual([
      "b",
    ]);
  });

  it("prepends to the first page, or starts one when nothing is loaded", () => {
    expect(
      prependComment(pages([c("a")]), c("n"))?.pages[0].data.map((x) => x.id),
    ).toEqual(["n", "a"]);
    expect(prependComment(undefined, c("n"))?.pages[0].data).toHaveLength(1);
  });
});
