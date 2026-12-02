import type { InfiniteData } from "@tanstack/react-query";

/**
 * Coming back to the app refetches stale queries, and an infinite list
 * refetches every page it has loaded, one request after another. After a long
 * scroll that's a burst of requests, and the refreshed pages can shift the
 * posts the person was reading. Past this many pages the list waits for a
 * pull-to-refresh instead.
 */
export const FOCUS_REFETCH_MAX_PAGES = 2;

/** `refetchOnWindowFocus` for a cursor-paginated list. */
export function refetchListOnFocus(query: {
  state: { data: unknown };
}): boolean {
  const data = query.state.data as InfiniteData<unknown> | undefined;
  return (data?.pages.length ?? 0) <= FOCUS_REFETCH_MAX_PAGES;
}
