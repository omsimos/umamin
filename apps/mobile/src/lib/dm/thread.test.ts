import type { UiDmMessage } from "@umamin/contracts/dm/client-state";
import { describe, expect, it } from "vitest";
import { newestSeq, newPeerMessages, reactionLabel, startsRun } from "./thread";

function msg(id: string, mine: boolean): UiDmMessage {
  return {
    id,
    mine,
    text: "hi",
    replyTo: null,
    myReaction: null,
    theirReaction: null,
    createdAt: 0,
  };
}

describe("newestSeq", () => {
  it("skips optimistic sends", () => {
    expect(newestSeq([msg("4", true), msg("local:abc", true)])).toBe(4);
    expect(newestSeq([msg("local:abc", true)])).toBe(0);
  });
});

describe("newPeerMessages", () => {
  const list = [
    msg("1", false),
    msg("2", true),
    msg("3", false),
    msg("4", false),
    msg("local:x", true),
  ];

  it("counts only the peer's messages after the anchor", () => {
    expect(newPeerMessages(list, 2)).toBe(2);
    expect(newPeerMessages(list, 0)).toBe(3);
  });

  it("is zero when nothing new arrived", () => {
    expect(newPeerMessages(list, 4)).toBe(0);
  });
});

describe("startsRun", () => {
  it("marks a change of sender", () => {
    const list = [msg("1", false), msg("2", false), msg("3", true)];
    expect(startsRun(list, 0)).toBe(true);
    expect(startsRun(list, 1)).toBe(false);
    expect(startsRun(list, 2)).toBe(true);
  });
});

describe("reactionLabel", () => {
  it("collapses a shared reaction into a count", () => {
    expect(reactionLabel({ myReaction: "🔥", theirReaction: "🔥" })).toBe(
      "🔥 2",
    );
    expect(reactionLabel({ myReaction: "🔥", theirReaction: "😂" })).toBe(
      "🔥😂",
    );
    expect(reactionLabel({ myReaction: null, theirReaction: "😂" })).toBe("😂");
    expect(reactionLabel({ myReaction: null, theirReaction: null })).toBeNull();
  });
});
