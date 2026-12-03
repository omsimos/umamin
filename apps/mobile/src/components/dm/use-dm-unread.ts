import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { useDmEnabled } from "./use-dm-enabled";

/**
 * Conversations with an unread message, like the website's useDmUnread.
 * Refetched when the app comes back to the foreground, never polled: an open
 * conversation is live over its socket, and a thread or the chat list
 * invalidates qk.dmUnread after reading.
 */
export function useDmUnread(): number {
  const enabled = useDmEnabled();
  const { data } = useQuery({
    queryKey: qk.dmUnread,
    queryFn: ({ signal }) =>
      getJson<{ count: number }>("/api/dm/unread", signal),
    enabled,
    staleTime: 30_000,
  });
  return enabled ? (data?.count ?? 0) : 0;
}
