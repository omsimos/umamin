import {
  focusManager,
  InfiniteQueryObserver,
  QueryClient,
} from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { FOCUS_REFETCH_MAX_PAGES, refetchListOnFocus } from "./focus-refetch";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  focusManager.setFocused(undefined);
});

/** A list with `pages` pages loaded, then the app leaves and comes back. */
async function requestsOnReturn(pages: number) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 } },
  });
  // Subscribes the cache to focus changes, as QueryClientProvider does.
  qc.mount();
  let requests = 0;
  const observer = new InfiniteQueryObserver(qc, {
    queryKey: ["list"],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      requests++;
      return { page: pageParam };
    },
    initialPageParam: 0,
    getNextPageParam: (last: { page: number }) => last.page + 1,
    refetchOnWindowFocus: refetchListOnFocus,
  });
  const unsubscribe = observer.subscribe(() => {});
  cleanups.push(() => {
    unsubscribe();
    qc.unmount();
    qc.clear();
  });
  await observer.refetch();
  for (let i = 1; i < pages; i++) await observer.fetchNextPage();

  requests = 0;
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  return requests;
}

describe("refetchListOnFocus", () => {
  it("refreshes a short list when the app comes back", async () => {
    expect(await requestsOnReturn(1)).toBe(1);
    expect(await requestsOnReturn(FOCUS_REFETCH_MAX_PAGES)).toBe(
      FOCUS_REFETCH_MAX_PAGES,
    );
  });

  it("leaves a long scroll alone instead of refetching every page", async () => {
    expect(await requestsOnReturn(FOCUS_REFETCH_MAX_PAGES + 5)).toBe(0);
  });
});
