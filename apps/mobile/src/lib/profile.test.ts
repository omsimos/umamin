import { describe, expect, it } from "vitest";
import {
  canOpenChat,
  collapseSpaces,
  relationshipPatch,
  sendLinkUrl,
  settingsChanged,
} from "./profile";

const viewer = { isFollowing: true, isBlocked: false, isBlockedBy: false };

describe("canOpenChat", () => {
  it("needs DMs on and a follow with no block either way", () => {
    expect(canOpenChat({ dm: true }, viewer)).toBe(true);
    expect(canOpenChat({ dm: false }, viewer)).toBe(false);
    expect(canOpenChat({ dm: true }, { ...viewer, isFollowing: false })).toBe(
      false,
    );
    expect(canOpenChat({ dm: true }, { ...viewer, isBlocked: true })).toBe(
      false,
    );
    expect(canOpenChat({ dm: true }, { ...viewer, isBlockedBy: true })).toBe(
      false,
    );
  });

  it("stays hidden until both reads arrive", () => {
    expect(canOpenChat(undefined, viewer)).toBe(false);
    expect(canOpenChat({ dm: true }, undefined)).toBe(false);
  });
});

describe("relationshipPatch", () => {
  it("counts a follow once", () => {
    expect(
      relationshipPatch({ followerCount: 4, isFollowing: false }, "follow"),
    ).toEqual({ followerCount: 5, isFollowing: true, followingDelta: 1 });
    expect(
      relationshipPatch({ followerCount: 5, isFollowing: true }, "follow"),
    ).toEqual({ followerCount: 5, isFollowing: true, followingDelta: 0 });
  });

  it("drops the follow when blocking someone you follow", () => {
    expect(
      relationshipPatch({ followerCount: 5, isFollowing: true }, "block"),
    ).toEqual({ followerCount: 4, isFollowing: false, followingDelta: -1 });
    expect(
      relationshipPatch({ followerCount: 5, isFollowing: false }, "block"),
    ).toEqual({ followerCount: 5, isFollowing: false, followingDelta: 0 });
  });

  it("never goes below zero", () => {
    expect(
      relationshipPatch({ followerCount: 0, isFollowing: true }, "unfollow")
        .followerCount,
    ).toBe(0);
  });
});

describe("settingsChanged", () => {
  const saved = {
    displayName: null,
    username: "umamin",
    question: "Ask me",
    bio: null,
  };
  const same = {
    displayName: "",
    username: "umamin",
    question: "Ask me",
    bio: "",
  };

  it("treats empty fields as matching nulls on the server", () => {
    expect(settingsChanged(same, saved)).toBe(false);
  });

  it("notices any edited field", () => {
    expect(settingsChanged({ ...same, bio: "hi" }, saved)).toBe(true);
    expect(settingsChanged({ ...same, username: "umamin2" }, saved)).toBe(true);
  });
});

describe("collapseSpaces", () => {
  it("turns newlines and runs of spaces into one space", () => {
    expect(collapseSpaces("a  b\n\nc")).toBe("a b c");
  });
});

describe("sendLinkUrl", () => {
  it("escapes the username into the path", () => {
    expect(sendLinkUrl("a b")).toBe("https://www.umamin.link/to/a%20b");
  });
});
