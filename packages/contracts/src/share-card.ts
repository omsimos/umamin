// The copy on the story-size (1080×1920) profile share card. The website
// paints it on a canvas (apps/web lib/share-card/profile-card.ts) and the app
// lays it out with views, so both read their text from this one model.

export interface ProfileCardUser {
  username: string;
  displayName?: string | null;
  bio?: string | null;
  question: string;
  imageUrl?: string | null;
  bannerImageUrl?: string | null;
  followerCount?: number | null;
}

export interface ProfileCardModel {
  name: string;
  handle: string;
  /** The anon-inbox prompt, rendered as a big editorial quote. */
  question: string;
  bio?: string;
  followers?: string;
  initials: string;
}

const MAX_BIO_CHARS = 80;

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max
    ? `${trimmed.slice(0, max - 1).trimEnd()}…`
    : trimmed;
}

export function profileCardModel(user: ProfileCardUser): ProfileCardModel {
  const bio = user.bio?.trim();
  const followers = user.followerCount ?? 0;
  return {
    name: user.displayName?.trim() || user.username,
    handle: `@${user.username}`,
    question: truncate(user.question, 150),
    ...(bio ? { bio: truncate(bio, MAX_BIO_CHARS) } : {}),
    ...(followers > 0
      ? {
          followers: `${new Intl.NumberFormat("en", {
            notation: "compact",
          }).format(followers)} ${followers === 1 ? "follower" : "followers"}`,
        }
      : {}),
    initials: user.username.slice(0, 2).toUpperCase(),
  };
}
