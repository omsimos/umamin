import { CLOSE, DM_CLOSED } from "@umamin/contracts/dm/protocol";
import { describe, expect, it } from "vitest";
import {
  closeOutcome,
  dmSocketUrl,
  FINAL_CLOSE_CODES,
  threadPreview,
  TOO_MANY_LIMIT,
  unreadLabel,
} from "./connection";

describe("dmSocketUrl", () => {
  it("swaps https for wss and encodes the username", () => {
    expect(dmSocketUrl("https://www.umamin.link/", "a b")).toBe(
      "wss://www.umamin.link/api/dm/socket/a%20b",
    );
  });

  it("uses ws for a plain http dev server", () => {
    expect(dmSocketUrl("http://192.168.1.5:3000", "josh")).toBe(
      "ws://192.168.1.5:3000/api/dm/socket/josh",
    );
  });
});

describe("closeOutcome", () => {
  it("reconnects after the room's 1-hour age close", () => {
    expect(FINAL_CLOSE_CODES.has(CLOSE.NORMAL)).toBe(false);
    expect(closeOutcome(CLOSE.NORMAL, true, 0)).toBe("reconnect");
  });

  it("stops for a block", () => {
    expect(FINAL_CLOSE_CODES.has(DM_CLOSED)).toBe(true);
    expect(closeOutcome(DM_CLOSED, false, 0)).toBe("unavailable");
  });

  it("asks for an update on a version mismatch", () => {
    expect(closeOutcome(CLOSE.VERSION, false, 0)).toBe("outdated");
  });

  it("treats a refused session as signed out", () => {
    expect(closeOutcome(CLOSE.UNAUTHORIZED, false, 0)).toBe("signedOut");
  });

  it("keeps retrying too-many refusals until the limit", () => {
    expect(closeOutcome(CLOSE.TOO_MANY, true, TOO_MANY_LIMIT - 1)).toBe(
      "reconnect",
    );
    expect(closeOutcome(CLOSE.TOO_MANY, true, TOO_MANY_LIMIT)).toBe("busy");
  });
});

describe("threadPreview", () => {
  it("prefixes my own last message", () => {
    expect(threadPreview({ preview: "hey", lastFromMe: true })).toBe(
      "You: hey",
    );
    expect(threadPreview({ preview: "hey", lastFromMe: false })).toBe("hey");
  });

  it("names an unsent message", () => {
    expect(threadPreview({ preview: null, lastFromMe: true })).toBe(
      "Message unsent",
    );
  });
});

describe("unreadLabel", () => {
  it("hides a zero count and caps large ones", () => {
    expect(unreadLabel(0)).toBeNull();
    expect(unreadLabel(7)).toBe("7");
    expect(unreadLabel(140)).toBe("99+");
  });
});
