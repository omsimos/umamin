import type { MusicRef } from "@umamin/contracts/music";
import { musicSourceUrl } from "@umamin/contracts/music";

// Port of the tokenizer in apps/web components/post-body.tsx: URLs, @mentions
// and #hashtags in one pass. The lookbehinds keep foo@bar.com from reading as
// a mention.
const TOKEN_RE =
  /(https?:\/\/[^\s]+)|(?<![\w@])@([a-zA-Z0-9_-]{1,30})|(?<![\w#])#([a-zA-Z0-9_]{1,50})/g;

export type ContentToken =
  | { type: "text"; value: string }
  | { type: "url"; value: string }
  | { type: "mention"; value: string }
  | { type: "hashtag"; value: string };

export function tokenizeContent(content: string): ContentToken[] {
  const tokens: ContentToken[] = [];
  let last = 0;
  const pushText = (value: string) => {
    if (!value) return;
    const prev = tokens[tokens.length - 1];
    if (prev?.type === "text") prev.value += value;
    else tokens.push({ type: "text", value });
  };

  for (const m of content.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    pushText(content.slice(last, idx));
    const [full, url, mention, hashtag] = m;
    if (url) {
      // The greedy match swallows trailing punctuation ("see https://x.com.").
      const trailing = url.match(/[).,!?;:'"\]]+$/)?.[0] ?? "";
      tokens.push({
        type: "url",
        value: trailing ? url.slice(0, -trailing.length) : url,
      });
      pushText(trailing);
    } else if (mention) {
      tokens.push({ type: "mention", value: mention });
    } else if (hashtag) {
      tokens.push({ type: "hashtag", value: hashtag });
    } else {
      pushText(full);
    }
    last = idx + full.length;
  }
  pushText(content.slice(last));
  return tokens;
}

/** Tokens with a key from their character offset, stable for a given text. */
export function keyedTokens(
  content: string,
): (ContentToken & { key: string })[] {
  let offset = 0;
  return tokenizeContent(content).map((token) => {
    const key = `t${offset}`;
    const sigil = token.type === "mention" || token.type === "hashtag" ? 1 : 0;
    offset += token.value.length + sigil;
    return { ...token, key };
  });
}

const APPLE_ID = /^([a-z]{2})\/(\d+)(?:\/(\d+))?$/;

/**
 * The public page for a song attachment, opened in the in-app browser.
 * Rebuilt from the validated token like every other music URL. Apple has no
 * source URL in contracts (no oEmbed), so its album link is built here.
 */
export function musicOpenUrl(ref: MusicRef): string | null {
  if (ref.provider === "apple") {
    const m = ref.id.match(APPLE_ID);
    if (!m) return null;
    const [, storefront, albumId, songId] = m;
    const base = `https://music.apple.com/${storefront}/album/${albumId}`;
    return songId ? `${base}?i=${songId}` : base;
  }
  return musicSourceUrl(ref);
}
