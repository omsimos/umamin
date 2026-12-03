import {
  POLL_ENDED_ERROR,
  POLL_PLUS_REQUIRED_ERROR,
} from "@umamin/contracts/poll";
import { IMAGE_AURA_REQUIRED_ERROR } from "@umamin/contracts/post-images";
import { PRO_REQUIRED_ERROR } from "@umamin/contracts/pro";
import { describe, expect, it } from "vitest";
import { friendlyError } from "./errors";

// The server no longer mentions Pro, but an older deployment did. Its exact
// wording is pinned here, so the app never shows a Pro offer from it.
const OLD_SERVER = {
  image:
    "Posting images unlocks at 50 aura. Keep engaging to get there, or get it now with Umamin Pro.",
  poll: "Polls are an Umamin+ perk: free once your account is a year old, or included with Umamin Pro.",
  group:
    "Creating a group is an Umamin+ perk: free once your account is a year old, or included with Umamin Pro.",
};

describe("friendlyError", () => {
  it.each([
    [
      OLD_SERVER.image,
      "Posting images unlocks at 50 aura. Keep engaging to get there.",
    ],
    [
      OLD_SERVER.poll,
      "Polls are an Umamin+ perk: free once your account is a year old.",
    ],
    [
      OLD_SERVER.group,
      "Creating a group is an Umamin+ perk: free once your account is a year old.",
    ],
  ])("drops the Pro clause from %s", (input, expected) => {
    expect(friendlyError(input)).toBe(expected);
  });

  it.each([IMAGE_AURA_REQUIRED_ERROR, POLL_PLUS_REQUIRED_ERROR])(
    "shows the current server copy as is: %s",
    (message) => {
      expect(message).not.toMatch(/\bpro\b/i);
      expect(friendlyError(message)).toBe(message);
    },
  );

  it("replaces a message that is only about Pro", () => {
    const out = friendlyError(PRO_REQUIRED_ERROR);
    expect(out).not.toMatch(/pro/i);
    expect(out.length).toBeGreaterThan(0);
  });

  it("leaves every other message alone", () => {
    expect(friendlyError(POLL_ENDED_ERROR)).toBe(POLL_ENDED_ERROR);
  });
});
