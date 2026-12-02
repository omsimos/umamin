import type { InfiniteData } from "@tanstack/react-query";
import type {
  FollowListResponse,
  FollowListUser,
} from "@umamin/contracts/types";

export type FollowTab = "followers" | "following";

type Pages = InfiniteData<FollowListResponse> | undefined;

/** The route's `tab` param. Anything else opens Followers, like the website. */
export function parseFollowTab(value: unknown): FollowTab {
  return value === "following" ? "following" : "followers";
}

export function followListPath(username: string, tab: FollowTab) {
  return `/api/user/${encodeURIComponent(username)}/${tab}`;
}

/**
 * True for any cached followers or following list (qk.followList). A follow
 * or block anywhere can add or remove a row in them.
 */
export function isFollowListKey(key: readonly unknown[]) {
  return (
    key[0] === "user" && (key[2] === "followers" || key[2] === "following")
  );
}

/** Ported from apps/web lib/query-cache.ts patchFollowListUser. */
export function patchFollowListUser(
  previous: Pages,
  userId: string,
  updater: (user: FollowListUser) => FollowListUser,
): Pages {
  if (!previous) return previous;
  return {
    ...previous,
    pages: previous.pages.map((page) => ({
      ...page,
      data: page.data.map((user) =>
        user.id === userId ? updater(user) : user,
      ),
    })),
  };
}

/**
 * Where a row's follow button lands once the server answers. "Already
 * following" and "already removed" mean the tap changed nothing, so the
 * caches it didn't own need no refresh.
 */
export function settleFollow(
  wasFollowing: boolean,
  res: { alreadyFollowing?: boolean; alreadyRemoved?: boolean },
): { isFollowing: boolean; changed: boolean } {
  if (res.alreadyFollowing) return { isFollowing: true, changed: false };
  if (res.alreadyRemoved) return { isFollowing: false, changed: false };
  return { isFollowing: !wasFollowing, changed: true };
}

/**
 * A page can come back empty while more remain: the server drops blocked
 * accounts after paging. An empty page doesn't grow the list, so the end of
 * the list never comes into view to ask for the next one.
 */
export function needsNextPage(
  data: Pages,
  state: { hasNextPage: boolean; isFetching: boolean; isError: boolean },
) {
  if (!data || !state.hasNextPage || state.isFetching || state.isError) {
    return false;
  }
  const last = data.pages[data.pages.length - 1];
  return !!last && last.data.length === 0;
}
