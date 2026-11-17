import { describe, expect, it } from "vitest";
import { keyedTokens, musicOpenUrl, tokenizeContent } from "./content-tokens";

describe("tokenizeContent", () => {
  it("splits links, mentions and hashtags out of text", () => {
    expect(tokenizeContent("hi @josh see https://a.dev #late")).toEqual([
      { type: "text", value: "hi " },
      { type: "mention", value: "josh" },
      { type: "text", value: " see " },
      { type: "url", value: "https://a.dev" },
      { type: "text", value: " " },
      { type: "hashtag", value: "late" },
    ]);
  });

  it("keeps trailing punctuation out of the link", () => {
    expect(tokenizeContent("go to https://a.dev/x).")).toEqual([
      { type: "text", value: "go to " },
      { type: "url", value: "https://a.dev/x" },
      { type: "text", value: ")." },
    ]);
  });

  it("doesn't read an email address as a mention", () => {
    expect(tokenizeContent("mail me@site.com")).toEqual([
      { type: "text", value: "mail me@site.com" },
    ]);
  });

  it("returns plain text untouched", () => {
    expect(tokenizeContent("just words\nand lines")).toEqual([
      { type: "text", value: "just words\nand lines" },
    ]);
    expect(tokenizeContent("")).toEqual([]);
  });
});

describe("keyedTokens", () => {
  it("keys each token by where it starts in the text", () => {
    expect(keyedTokens("@a @a #b x").map((t) => t.key)).toEqual([
      "t0",
      "t2",
      "t3",
      "t5",
      "t6",
      "t8",
    ]);
  });
});

describe("musicOpenUrl", () => {
  it("builds Apple Music album and song links", () => {
    expect(musicOpenUrl({ provider: "apple", id: "us/123" })).toBe(
      "https://music.apple.com/us/album/123",
    );
    expect(musicOpenUrl({ provider: "apple", id: "us/123/456" })).toBe(
      "https://music.apple.com/us/album/123?i=456",
    );
  });

  it("refuses a tampered Apple token", () => {
    expect(
      musicOpenUrl({ provider: "apple", id: "us/123/../evil" }),
    ).toBeNull();
  });

  it("uses the canonical track page for the other providers", () => {
    expect(
      musicOpenUrl({ provider: "spotify", id: "4uLU6hMCjMI75M1A2tKUQC" }),
    ).toBe("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC");
    expect(musicOpenUrl({ provider: "youtube", id: "dQw4w9WgXcQ" })).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
  });
});
