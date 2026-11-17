import { describe, expect, it } from "vitest";
import { keyedTokens, tokenizePostBody } from "./post-body";

describe("tokenizePostBody", () => {
  it("returns one text token for plain text", () => {
    expect(tokenizePostBody("hello there")).toEqual([
      { type: "text", text: "hello there" },
    ]);
  });

  it("splits links, mentions and hashtags out of the text", () => {
    expect(
      tokenizePostBody("hi @josh_xfi see https://umamin.link #tea"),
    ).toEqual([
      { type: "text", text: "hi " },
      { type: "mention", username: "josh_xfi" },
      { type: "text", text: " see " },
      { type: "url", url: "https://umamin.link" },
      { type: "text", text: " " },
      { type: "hashtag", tag: "tea" },
    ]);
  });

  it("gives trailing punctuation back to the text", () => {
    expect(tokenizePostBody("(go to https://a.com/x).")).toEqual([
      { type: "text", text: "(go to " },
      { type: "url", url: "https://a.com/x" },
      { type: "text", text: ")." },
    ]);
  });

  it("doesn't treat an email address as a mention", () => {
    expect(tokenizePostBody("mail foo@bar.com")).toEqual([
      { type: "text", text: "mail foo@bar.com" },
    ]);
  });

  it("keeps line breaks in the text", () => {
    expect(tokenizePostBody("a\n\n@b")).toEqual([
      { type: "text", text: "a\n\n" },
      { type: "mention", username: "b" },
    ]);
  });
});

describe("keyedTokens", () => {
  it("keys each token by where it starts in the text", () => {
    expect(keyedTokens("hi @ab #c https://x.io").map((t) => t.key)).toEqual([
      "0",
      "3",
      "6",
      "7",
      "9",
      "10",
    ]);
  });
});
