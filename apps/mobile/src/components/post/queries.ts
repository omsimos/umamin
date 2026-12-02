import { useQuery } from "@tanstack/react-query";
import type { PostResponse } from "@umamin/contracts/types";
import { ApiError, getJson } from "@/lib/api";
import { overlayOwnPost } from "@/lib/post-cache";
import { qk } from "@/lib/query-keys";
import { getOwnChanges } from "./cache";

/** One post with the viewer's overlay, or null when it's gone or hidden. */
export async function fetchPost(
  id: string,
  signal?: AbortSignal,
): Promise<PostResponse> {
  try {
    return await getJson<PostResponse>(
      `/api/posts/${encodeURIComponent(id)}`,
      signal,
    );
  } catch (err) {
    // A missing post answers 200 with a `null` body, which getJson reports
    // as an error with that status.
    if (err instanceof ApiError && (err.status === 200 || err.status === 404)) {
      return null;
    }
    throw err;
  }
}

function selectOwnPost(post: PostResponse): PostResponse {
  return overlayOwnPost(post, getOwnChanges());
}

export function usePost(id: string | undefined) {
  return useQuery({
    queryKey: qk.post(id ?? ""),
    queryFn: ({ signal }) => fetchPost(id ?? "", signal),
    enabled: !!id,
    select: selectOwnPost,
  });
}
