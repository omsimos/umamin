import { useQuery } from "@tanstack/react-query";
import type { FeatureFlagsResponse } from "@umamin/contracts/types";
import { getJson } from "@/lib/api";
import { qk } from "@/lib/query-keys";

/** The global switches from /api/flags, shared through qk.flags. */
export function useFeatureFlags() {
  return useQuery({
    queryKey: qk.flags,
    queryFn: ({ signal }) =>
      getJson<FeatureFlagsResponse>("/api/flags", signal),
    staleTime: 5 * 60_000,
  });
}

/**
 * Whether Chats (DMs) are on. Fails closed like the website: while the flags
 * load or when they fail, Chats stay hidden. The Inbox tab can use this to
 * hide its Chats segment.
 */
export function useDmEnabled(): boolean {
  return useFeatureFlags().data?.dm ?? false;
}
