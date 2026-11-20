import NetInfo from "@react-native-community/netinfo";
import {
  focusManager,
  onlineManager,
  QueryClient,
} from "@tanstack/react-query";
import { AppState, type AppStateStatus } from "react-native";
import { ApiError } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A 4xx won't change on retry; a dropped connection or a 5xx might.
      retry: (count, err) =>
        count < 2 &&
        !(err instanceof ApiError && err.status >= 400 && err.status < 500),
    },
    mutations: {
      // The default pauses a mutation while offline and runs it on reconnect,
      // so the button spins forever and a send the person gave up on (an
      // anonymous message, say) still goes out later. callAction already
      // turns a dropped connection into an error the screen shows.
      networkMode: "always",
    },
  },
});

// React Native has no window focus or navigator.onLine, so wire TanStack
// Query's refetch-on-focus and pause-while-offline to the native signals.
export function wireQueryLifecycle() {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
      setOnline(state.isConnected !== false);
    }),
  );

  const sub = AppState.addEventListener("change", (status: AppStateStatus) => {
    focusManager.setFocused(status === "active");
  });
  return () => sub.remove();
}

// Per-user state that lives outside the query cache (for example the post
// cache's memory of your own recent likes and posts). Anything like that
// registers here so it's wiped together with the cache.
const userStateResets = new Set<() => void>();

export function onUserStateReset(reset: () => void): () => void {
  userStateResets.add(reset);
  return () => {
    userStateResets.delete(reset);
  };
}

/**
 * Forgets everything that belongs to the signed-in account. Called when a
 * session starts or ends, so one account's data never shows in another's.
 */
export function clearUserState() {
  queryClient.clear();
  for (const reset of userStateResets) reset();
}
