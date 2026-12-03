import {
  POLL_ENDED_ERROR,
  POLL_PLUS_REQUIRED_ERROR,
} from "@umamin/contracts/poll";
import { IMAGE_AURA_REQUIRED_ERROR } from "@umamin/contracts/post-images";
import { PRO_REQUIRED_ERROR } from "@umamin/contracts/pro";
import { describe, expect, it } from "vitest";
import { friendlyError } from "./errors";

// The real server strings, so a reworded server message that brings Pro back
// into the app fails here instead of in App Review.
const GROUP_PLUS_REQUIRED_ERROR =
  "Creating a group is an Umamin+ perk: free once your account is a year old, or included with Umamin Pro.";

describe("friendlyError", () => {
  it.each([
    [
      IMAGE_AURA_REQUIRED_ERROR,
      "Posting images unlocks at 50 aura. Keep engaging to get there.",
    ],
    [
      POLL_PLUS_REQUIRED_ERROR,
      "Polls are an Umamin+ perk: free once your account is a year old.",
    ],
    [
      GROUP_PLUS_REQUIRED_ERROR,
      "Creating a group is an Umamin+ perk: free once your account is a year old.",
    ],
  ])("drops the Pro clause from %s", (input, expected) => {
    expect(friendlyError(input)).toBe(expected);
  });

  it("replaces a message that is only about Pro", () => {
    const out = friendlyError(PRO_REQUIRED_ERROR);
    expect(out).not.toMatch(/pro/i);
    expect(out.length).toBeGreaterThan(0);
  });

  it("leaves every other message alone", () => {
    expect(friendlyError(POLL_ENDED_ERROR)).toBe(POLL_ENDED_ERROR);
  });
});
