import { type QueryClient, useQuery } from "@tanstack/react-query";
import type {
  CurrentUserData,
  CurrentUserResponse,
  FeatureFlagsResponse,
  PublicUserWithBadge,
  UserProfileViewerResponse,
} from "@umamin/contracts/types";
import { getJson } from "@/lib/api";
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

/** One user's public profile. A missing user answers 404 (ApiError). */
export function useProfile(username: string) {
  return useQuery({
    queryKey: qk.profile(username),
    queryFn: ({ signal }) =>
      getJson<PublicUserWithBadge>(
        `/api/public/user/${encodeURIComponent(username)}`,
        signal,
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

/** Applies a change to a cached public profile, if one is cached. */
export function patchProfile(
  queryClient: QueryClient,
  username: string,
  update: (user: PublicUserWithBadge) => Partial<PublicUserWithBadge>,
) {
  queryClient.setQueryData<PublicUserWithBadge>(
    qk.profile(username),
    (current) => (current ? { ...current, ...update(current) } : current),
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
