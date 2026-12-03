import { describe, expect, it } from "vitest";
import { leaderboardValueLabel, rankCard } from "./leaderboard";

describe("rankCard", () => {
  it("says when the viewer is hidden", () => {
    expect(
      rankCard("aura", { rank: null, value: 90, hidden: true }, false, 50).kind,
    ).toBe("hidden");
  });

  it("states the rank and value", () => {
    expect(
      rankCard("aura", { rank: 3, value: 1234, hidden: false }, true, 50).text,
    ).toBe("You're #3 with 1,234 aura.");
    expect(
      rankCard("streak", { rank: 12, value: 40, hidden: false }, true, 50).text,
    ).toBe("You're #12 with a 40-day best streak.");
  });

  it("says tied at the cut when the rank is listed but the row isn't", () => {
    const card = rankCard(
      "aura",
      { rank: 48, value: 60, hidden: false },
      false,
      48,
    );
    expect(card).toMatchObject({ kind: "ranked", tied: true });
    expect(card.text).toBe("You're tied at #48 with 60 aura.");
  });

  it("isn't tied when the rank is past the last listed one", () => {
    expect(
      rankCard("aura", { rank: 51, value: 10, hidden: false }, false, 50),
    ).toMatchObject({ tied: false });
  });

  it("separates past-the-cap from not-started", () => {
    expect(
      rankCard("aura", { rank: null, value: 5, hidden: false }, false, 50).text,
    ).toBe("You're not in the top 1,000 yet. Keep going.");
    expect(
      rankCard("streak", { rank: null, value: 1, hidden: false }, false, 50)
        .text,
    ).toBe("Post or share a note 2 days in a row to start a streak.");
  });
});

describe("leaderboardValueLabel", () => {
  it("pluralizes days", () => {
    expect(leaderboardValueLabel("streak", 1)).toBe("1 day");
    expect(leaderboardValueLabel("streak", 7)).toBe("7 days");
    expect(leaderboardValueLabel("aura", 12000)).toBe("12,000 aura");
  });
});
