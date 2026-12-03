import type { QueryClient } from "@tanstack/react-query";
import type { GroupPageData } from "@umamin/contracts/types";
import { getJson } from "@/lib/api";
import {
  addProfilePatch,
  type LocalProfilePatch,
  settleProfile,
} from "@/lib/profile";
import { qk } from "@/lib/query-keys";

// How long the server's edge cache keeps GET /api/groups/:tag (s-maxage).
const GROUP_CACHE_MS = 120_000;

// Edits this device made to a group, by tag. A refetch inside the cache
// window can return the group as it was before the edit.
const localEdits = new Map<string, LocalProfilePatch>();

/** The group page read, with this device's recent edits laid over it. */
export async function fetchGroup(tag: string, signal?: AbortSignal) {
  const fresh = await getJson<GroupPageData>(
    `/api/groups/${encodeURIComponent(tag)}`,
    signal,
  );
  return settleProfile(fresh, localEdits.get(tag), Date.now(), GROUP_CACHE_MS);
}

/** Applies an edit to the cached group page and to the next few fetches. */
export function patchGroup(
  queryClient: QueryClient,
  tag: string,
  fields: Partial<GroupPageData>,
) {
  localEdits.set(
    tag,
    addProfilePatch(localEdits.get(tag), fields, Date.now(), GROUP_CACHE_MS),
  );
  queryClient.setQueryData<GroupPageData | null>(qk.group(tag), (current) =>
    current ? { ...current, ...fields } : current,
  );
}
