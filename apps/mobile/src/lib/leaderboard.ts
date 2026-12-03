import {
  LEADERBOARD_MIN_VALUE,
  LEADERBOARD_RANK_CAP,
  type LeaderboardRankResponse,
  type LeaderboardTab,
} from "@umamin/contracts/leaderboard";

const number = new Intl.NumberFormat("en-US");

export type RankCard =
  | { kind: "hidden"; text: string }
  | { kind: "ranked"; rank: number; tied: boolean; text: string }
  | { kind: "unranked"; text: string };

/**
 * The "your rank" line under the leaderboard tabs, with the website's wording
 * (apps/web leaderboard-client.tsx ViewerRankCard).
 */
export function rankCard(
  tab: LeaderboardTab,
  data: LeaderboardRankResponse,
  // Whether the viewer has a row in the top 50, and the last listed rank.
  viewerListed: boolean,
  lastListedRank: number,
): RankCard {
  if (data.hidden) {
    return { kind: "hidden", text: "You're hidden from leaderboards." };
  }
  if (data.rank != null) {
    // A tie that straddles the top-50 cut lists the older accounts, so the
    // viewer can hold a rank the list shows without their own row in it.
    const tied = !viewerListed && data.rank <= lastListedRank;
    const what =
      tab === "aura"
        ? `${number.format(data.value)} aura`
        : `a ${data.value}-day best streak`;
    return {
      kind: "ranked",
      rank: data.rank,
      tied,
      text: `You're ${tied ? "tied at " : ""}#${data.rank} with ${what}.`,
    };
  }
  if (data.value >= LEADERBOARD_MIN_VALUE[tab]) {
    return {
      kind: "unranked",
      text: `You're not in the top ${number.format(LEADERBOARD_RANK_CAP)} yet. Keep going.`,
    };
  }
  return {
    kind: "unranked",
    text:
      tab === "aura"
        ? "Earn aura when people like, comment on or repost your posts."
        : `Post or share a note ${LEADERBOARD_MIN_VALUE.streak} days in a row to start a streak.`,
  };
}

export function leaderboardValueLabel(tab: LeaderboardTab, value: number) {
  return tab === "aura"
    ? `${number.format(value)} aura`
    : `${number.format(value)} ${value === 1 ? "day" : "days"}`;
}
