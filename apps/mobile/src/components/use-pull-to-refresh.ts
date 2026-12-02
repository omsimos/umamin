import { onlineManager } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useToast } from "@/components/ui";
import {
  REFRESH_FAILED_MESSAGE,
  type RefreshOutcome,
  refreshFailed,
} from "@/lib/refresh";

/**
 * Pull-to-refresh state for a list's RefreshControl. It spins only for the
 * pull itself, not for the background refetches TanStack Query runs on its
 * own, and keeps the cached content on screen either way.
 *
 * When the refresh fails it says so in a toast. `refresh` should resolve with
 * the `refetch()` results (they carry `isError`), or reject: pass
 * `throwOnError: true` to `refetchQueries` and `invalidateQueries`, which
 * otherwise resolve even when a query failed.
 *
 * Going offline ends the pull at once. A paused fetch would otherwise keep
 * the spinner going until the connection returns, and the offline banner
 * already says what's wrong.
 */
export function usePullToRefresh(refresh: () => Promise<unknown>) {
  const toast = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const offline = whenOffline();
    try {
      const outcome = await Promise.race<RefreshOutcome>([
        refresh().then(
          (value) => ({ kind: "settled", value }),
          (error: unknown) => ({ kind: "threw", error }),
        ),
        offline.promise.then(() => ({ kind: "offline" })),
      ]);
      if (refreshFailed(outcome, onlineManager.isOnline())) {
        toast.show(REFRESH_FAILED_MESSAGE, "error");
      }
    } finally {
      offline.stop();
      setRefreshing(false);
    }
  }, [refresh, toast]);
  return { refreshing, onRefresh };
}

function whenOffline() {
  let stop = () => {};
  const promise = new Promise<void>((resolve) => {
    if (!onlineManager.isOnline()) {
      resolve();
      return;
    }
    stop = onlineManager.subscribe((online) => {
      if (!online) resolve();
    });
  });
  return { promise, stop: () => stop() };
}
