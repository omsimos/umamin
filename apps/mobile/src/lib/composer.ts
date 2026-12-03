import { POLL_MIN_OPTIONS, sanitizePollOptions } from "@umamin/contracts/poll";

// createPostAction's limits (apps/web api/actions/post.ts). The server trims,
// so the count here is on the trimmed text too.
export const POST_MAX_LENGTH = 500;
export const COMMENT_MAX_LENGTH = 500;

export type ComposerDraft = {
  content: string;
  // Images attached, and how many are still compressing or uploading, or
  // failed. A failed tile blocks posting so an image the user can see is
  // never silently dropped.
  images: { ready: number; busy: number; failed: number };
  poll: { options: string[] } | null;
};

export type ComposerCheck =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "empty"
        | "too-long"
        | "uploading"
        | "failed-image"
        | "poll-question"
        | "poll-options";
    };

/** Whether the post button is live, and if not, why (for the hint line). */
export function checkComposer(draft: ComposerDraft): ComposerCheck {
  const text = draft.content.trim();
  if (text.length > POST_MAX_LENGTH) return { ok: false, reason: "too-long" };
  if (draft.images.failed > 0) return { ok: false, reason: "failed-image" };
  if (draft.images.busy > 0) return { ok: false, reason: "uploading" };
  if (draft.poll) {
    if (!text) return { ok: false, reason: "poll-question" };
    if (sanitizePollOptions(draft.poll.options).length < POLL_MIN_OPTIONS) {
      return { ok: false, reason: "poll-options" };
    }
  }
  if (!text && draft.images.ready === 0) return { ok: false, reason: "empty" };
  return { ok: true };
}

export const COMPOSER_HINTS: Record<
  Exclude<ComposerCheck, { ok: true }>["reason"],
  string | null
> = {
  empty: null,
  "too-long": `Posts can be up to ${POST_MAX_LENGTH} characters.`,
  uploading: null,
  "failed-image": "Retry or remove the failed image to post.",
  "poll-question": "Write your question above the poll.",
  "poll-options": `Add at least ${POLL_MIN_OPTIONS} different options.`,
};

/** "12 left" once the text is within 50 characters of the limit. */
export function remainingLabel(content: string, max = POST_MAX_LENGTH) {
  const left = max - content.length;
  return left <= 50 ? String(left) : null;
}
