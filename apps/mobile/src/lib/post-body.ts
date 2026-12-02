export type BodyToken =
  | { type: "text"; text: string }
  | { type: "url"; url: string }
  | { type: "mention"; username: string }
  | { type: "hashtag"; tag: string };

// Same pattern as apps/web components/post-body.tsx: URLs, @mentions and
// #hashtags in one pass. The lookbehinds keep foo@bar.com from turning into a
// mention.
const TOKEN_RE =
  /(https?:\/\/[^\s]+)|(?<![\w@])@([a-zA-Z0-9_-]{1,30})|(?<![\w#])#([a-zA-Z0-9_]{1,50})/g;
const TRAILING_PUNCTUATION = /[).,!?;:'"\]]+$/;

/**
 * Splits post or comment text into plain runs, links, mentions and hashtags.
 * Trailing punctuation the greedy URL match swallows ("see https://x.com.")
 * goes back into the text, so the link stays valid.
 */
export function tokenizePostBody(content: string): BodyToken[] {
  const tokens: BodyToken[] = [];
  const pushText = (text: string) => {
    if (!text) return;
    const last = tokens.at(-1);
    if (last?.type === "text") last.text += text;
    else tokens.push({ type: "text", text });
  };

  let last = 0;
  for (const m of content.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    pushText(content.slice(last, idx));
    const [full, url, mention, hashtag] = m;
    if (url) {
      const trailing = url.match(TRAILING_PUNCTUATION)?.[0] ?? "";
      const clean = trailing ? url.slice(0, -trailing.length) : url;
      if (clean.length > "https://".length)
        tokens.push({ type: "url", url: clean });
      else pushText(clean);
      pushText(trailing);
    } else if (mention) {
      tokens.push({ type: "mention", username: mention });
    } else if (hashtag) {
      tokens.push({ type: "hashtag", tag: hashtag });
    } else {
      pushText(full);
    }
    last = idx + full.length;
  }
  pushText(content.slice(last));
  return tokens;
}

function tokenLength(token: BodyToken) {
  switch (token.type) {
    case "text":
      return token.text.length;
    case "url":
      return token.url.length;
    case "mention":
      return token.username.length + 1;
    case "hashtag":
      return token.tag.length + 1;
  }
}

/**
 * The tokens with a React key each: where the token starts in the text,
 * which is unique within a post and stable across renders.
 */
export function keyedTokens(content: string) {
  let offset = 0;
  return tokenizePostBody(content).map((token) => {
    const key = String(offset);
    offset += tokenLength(token);
    return { token, key };
  });
}
