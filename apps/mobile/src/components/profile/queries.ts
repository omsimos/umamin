import { type QueryClient, useQuery } from "@tanstack/react-query";
import type {
  CurrentUserData,
  CurrentUserResponse,
  FeatureFlagsResponse,
  PublicUserWithBadge,
  UserProfileViewerResponse,
} from "@umamin/contracts/types";
import { getJson } from "@/lib/api";
import {
  addProfilePatch,
  type LocalProfilePatch,
  settleProfile,
} from "@/lib/profile";
import { qk } from "@/lib/query-keys";

/** The global switches (DMs, content moderation). Hidden until known. */
export function useFlags() {
  return useQuery({
    queryKey: qk.flags,
    queryFn: ({ signal }) =>
      getJson<FeatureFlagsResponse>("/api/flags", signal),
    staleTime: 5 * 60_000,
  });
}

// Changes this device made to public profiles, by username. The profile read
// is edge-cached, so a refetch keeps these until the cache has caught up.
const localPatches = new Map<string, LocalProfilePatch>();

/** One user's public profile. A missing user answers 404 (ApiError). */
export function useProfile(username: string) {
  return useQuery({
    queryKey: qk.profile(username),
    queryFn: async ({ signal }) =>
      settleProfile(
        await getJson<PublicUserWithBadge>(
          `/api/public/user/${encodeURIComponent(username)}`,
          signal,
        ),
        localPatches.get(username),
        Date.now(),
      ),
    enabled: !!username,
  });
}

/** Follow, block and mute state between the viewer and this profile. */
export function useProfileViewer(username: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.profileViewer(username),
    queryFn: ({ signal }) =>
      getJson<UserProfileViewerResponse>(
        `/api/user/${encodeURIComponent(username)}/viewer`,
        signal,
      ),
    enabled: enabled && !!username,
  });
}

export function userPostsPath(username: string) {
  return `/api/public/user/${encodeURIComponent(username)}/posts`;
}

/** Applies a change to the signed-in user in the /api/me cache. */
export function patchMe(
  queryClient: QueryClient,
  update: (user: CurrentUserData) => Partial<CurrentUserData>,
) {
  queryClient.setQueryData<CurrentUserResponse>(qk.me, (current) =>
    current?.user
      ? { ...current, user: { ...current.user, ...update(current.user) } }
      : current,
  );
}

/**
 * Applies a change to a public profile: to the cached copy if there is one,
 * and to the next few fetches, which can come from the server's edge cache.
 */
export function patchProfile(
  queryClient: QueryClient,
  username: string,
  update: (
    user: PublicUserWithBadge | undefined,
  ) => Partial<PublicUserWithBadge>,
) {
  const key = qk.profile(username);
  const fields = update(queryClient.getQueryData<PublicUserWithBadge>(key));
  localPatches.set(
    username,
    addProfilePatch(localPatches.get(username), fields, Date.now()),
  );
  queryClient.setQueryData<PublicUserWithBadge>(key, (current) =>
    current ? { ...current, ...fields } : current,
  );
}

export function patchViewer(
  queryClient: QueryClient,
  username: string,
  update: Partial<UserProfileViewerResponse>,
) {
  queryClient.setQueryData<UserProfileViewerResponse>(
    qk.profileViewer(username),
    (current) => (current ? { ...current, ...update } : current),
  );
}
