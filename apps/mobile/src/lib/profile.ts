import type {
  FeatureFlagsResponse,
  UserProfileViewerResponse,
} from "@umamin/contracts/types";
import { PUBLIC_SITE_URL } from "./config";

/** The anonymous send page people share: /to/<username>. */
export function sendLinkUrl(username: string) {
  return `${PUBLIC_SITE_URL}/to/${encodeURIComponent(username)}`;
}

/** The public profile page, what the website's "Share profile" hands out. */
export function profileUrl(username: string) {
  return `${PUBLIC_SITE_URL}/user/${encodeURIComponent(username)}`;
}

/**
 * Whether a profile shows "Chat". Same rule as the website's profile page:
 * DMs are on and the viewer follows them with no block either way. The chat
 * screen explains when the other half of the mutual follow is missing.
 */
export function canOpenChat(
  flags: Pick<FeatureFlagsResponse, "dm"> | undefined,
  viewer:
    | Pick<
        UserProfileViewerResponse,
        "isFollowing" | "isBlocked" | "isBlockedBy"
      >
    | undefined,
) {
  return (
    !!flags?.dm &&
    !!viewer?.isFollowing &&
    !viewer.isBlocked &&
    !viewer.isBlockedBy
  );
}

/**
 * The counts to show right after a follow, unfollow or block, before the
 * server answers. Blocking someone you follow also drops that follow.
 */
export function relationshipPatch(
  current: { followerCount: number; isFollowing: boolean },
  change: "follow" | "unfollow" | "block" | "unblock",
): { followerCount: number; isFollowing: boolean; followingDelta: number } {
  const drop = (n: number) => Math.max(n - 1, 0);
  switch (change) {
    case "follow":
      return current.isFollowing
        ? { ...current, followingDelta: 0 }
        : {
            followerCount: current.followerCount + 1,
            isFollowing: true,
            followingDelta: 1,
          };
    case "unfollow":
    case "block":
      return current.isFollowing
        ? {
            followerCount: drop(current.followerCount),
            isFollowing: false,
            followingDelta: -1,
          }
        : { ...current, followingDelta: 0 };
    case "unblock":
      return { ...current, followingDelta: 0 };
  }
}

/**
 * How long the server's edge cache keeps GET /api/public/user/:username
 * (apps/web PUBLIC_PROFILE_MAX_AGE_SECONDS). A refetch inside this window can
 * return a copy older than a change this device just made.
 */
export const PUBLIC_PROFILE_CACHE_MS = 300_000;

/** Fields this device changed on a public profile, and when. */
export type LocalProfilePatch = { fields: Record<string, unknown>; at: number };

/** Adds a change to the fields already patched inside the cache window. */
export function addProfilePatch(
  prev: LocalProfilePatch | undefined,
  fields: Record<string, unknown>,
  now: number,
  windowMs = PUBLIC_PROFILE_CACHE_MS,
): LocalProfilePatch {
  const live = prev && now - prev.at < windowMs;
  return { fields: { ...(live ? prev.fields : {}), ...fields }, at: now };
}

/**
 * A fetched public profile with this device's recent changes laid over it,
 * like the website's settleLoadedProfile: after a follow, the edge cache can
 * still answer with the old follower count for up to five minutes.
 */
export function settleProfile<T extends object>(
  fresh: T,
  local: LocalProfilePatch | undefined,
  now: number,
  windowMs = PUBLIC_PROFILE_CACHE_MS,
): T {
  if (!local || now - local.at >= windowMs) return fresh;
  return { ...fresh, ...local.fields };
}

export type GeneralSettings = {
  displayName: string;
  username: string;
  question: string;
  bio: string;
};

/**
 * The website collapses every run of whitespace, newlines included, while
 * typing in these fields. Matching it keeps a bio the same on both.
 */
export function collapseSpaces(value: string) {
  return value.replace(/\s+/g, " ");
}

export function settingsChanged(
  next: GeneralSettings,
  saved: {
    displayName?: string | null;
    username: string;
    question: string;
    bio?: string | null;
  },
) {
  return (
    next.username !== saved.username ||
    next.question !== saved.question ||
    next.bio !== (saved.bio ?? "") ||
    next.displayName !== (saved.displayName ?? "")
  );
}
