import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { NoteItem, NotesResponse } from "@umamin/contracts/types";
import { ApiError, getJson, withQuery } from "@/lib/api";
import { uniqueById } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";

export function useNotes() {
  const query = useInfiniteQuery({
    queryKey: qk.notes,
    queryFn: ({ pageParam, signal }) =>
      getJson<NotesResponse>(
        withQuery("/api/notes", { cursor: pageParam }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const items = uniqueById(query.data?.pages.map((p) => p.data) ?? []);
  return { ...query, items };
}

/** The signed-in person's own note, or null when they have none. */
export function useCurrentNote() {
  return useQuery({
    queryKey: qk.currentNote,
    queryFn: async ({ signal }) => {
      try {
        return await getJson<NoteItem>("/api/notes/current", signal);
      } catch (err) {
        // The route answers a literal JSON null when there's no note, which
        // getJson reports as an unreadable 200.
        if (err instanceof ApiError && err.status === 200) return null;
        throw err;
      }
    },
  });
}
