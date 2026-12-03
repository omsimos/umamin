import type { InfiniteData } from "@tanstack/react-query";
import type {
  FollowListResponse,
  FollowListUser,
} from "@umamin/contracts/types";
import { describe, expect, it } from "vitest";
import {
  followListPath,
  isFollowListKey,
  needsNextPage,
  parseFollowTab,
  patchFollowListUser,
  settleFollow,
} from "./follow-list";
import { qk } from "./query-keys";

const user = (id: string, isFollowing = false) =>
  ({ id, username: id, isFollowing }) as FollowListUser;

const pages = (
  ...data: FollowListUser[][]
): InfiniteData<FollowListResponse> => ({
  pageParams: data.map((_, i) => (i === 0 ? null : `c${i}`)),
  pages: data.map((page, i) => ({
    data: page,
    nextCursor: i === data.length - 1 ? "more" : `c${i + 1}`,
    viewerId: "me",
  })),
});

const idle = { hasNextPage: true, isFetching: false, isError: false };

describe("parseFollowTab", () => {
  it("opens following only when asked for it", () => {
    expect(parseFollowTab("following")).toBe("following");
    expect(parseFollowTab("followers")).toBe("followers");
    expect(parseFollowTab(undefined)).toBe("followers");
    expect(parseFollowTab(["following"])).toBe("followers");
  });
});

describe("followListPath", () => {
  it("encodes the username into the users route", () => {
    expect(followListPath("a b", "following")).toBe(
      "/api/user/a%20b/following",
    );
  });
});

describe("isFollowListKey", () => {
  it("matches both lists and nothing else under a profile", () => {
    expect(isFollowListKey(qk.followList("ann", "followers"))).toBe(true);
    expect(isFollowListKey(qk.followList("ann", "following"))).toBe(true);
    expect(isFollowListKey(qk.profile("ann"))).toBe(false);
    expect(isFollowListKey(qk.profileViewer("ann"))).toBe(false);
    expect(isFollowListKey(qk.userPosts("ann"))).toBe(false);
    expect(isFollowListKey(qk.feed("following"))).toBe(false);
  });
});

describe("patchFollowListUser", () => {
  it("patches the user on whichever page holds them", () => {
    const next = patchFollowListUser(
      pages([user("a"), user("b")], [user("c")]),
      "c",
      (u) => ({ ...u, isFollowing: true }),
    );
    expect(next?.pages[1]?.data[0]?.isFollowing).toBe(true);
    expect(next?.pages[0]?.data.map((u) => u.isFollowing)).toEqual([
      false,
      false,
    ]);
  });

  it("leaves an uncached list alone", () => {
    expect(patchFollowListUser(undefined, "a", (u) => u)).toBeUndefined();
  });
});

describe("settleFollow", () => {
  it("flips the state after a real follow or unfollow", () => {
    expect(settleFollow(false, {})).toEqual({
      isFollowing: true,
      changed: true,
    });
    expect(settleFollow(true, {})).toEqual({
      isFollowing: false,
      changed: true,
    });
  });

  it("trusts the server when the tap was a no-op", () => {
    // Stale row: it showed Follow, but the server already had the follow.
    expect(settleFollow(false, { alreadyFollowing: true })).toEqual({
      isFollowing: true,
      changed: false,
    });
    expect(settleFollow(true, { alreadyRemoved: true })).toEqual({
      isFollowing: false,
      changed: false,
    });
  });
});

describe("needsNextPage", () => {
  it("asks again when the last page came back empty with more to come", () => {
    expect(needsNextPage(pages([user("a")], []), idle)).toBe(true);
  });

  it("waits for the scroll when the last page has rows", () => {
    expect(needsNextPage(pages([], [user("a")]), idle)).toBe(false);
  });

  it("stops at the end, mid-fetch and after an error", () => {
    const empty = pages([]);
    expect(needsNextPage(empty, { ...idle, hasNextPage: false })).toBe(false);
    expect(needsNextPage(empty, { ...idle, isFetching: true })).toBe(false);
    expect(needsNextPage(empty, { ...idle, isError: true })).toBe(false);
    expect(needsNextPage(undefined, idle)).toBe(false);
  });
});
