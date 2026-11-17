import type {
  ContentReportKind,
  ContentReportReason,
  ContentReportResolution,
} from "@umamin/db/schema/content-report";

export type { ContentReportKind, ContentReportReason, ContentReportResolution };

// Reports about anything outside DMs (reportContentAction). DM reports have
// their own reasons and queue in dm/.

export const CONTENT_REPORT_KINDS = [
  "message",
  "post",
  "comment",
  "note",
  "user",
] as const satisfies readonly ContentReportKind[];

export const CONTENT_REPORT_REASONS = [
  "harassment",
  "sexual",
  "minor_safety",
  "spam",
  "other",
] as const satisfies readonly ContentReportReason[];

export const CONTENT_REPORT_REASON_LABELS: Record<ContentReportReason, string> =
  {
    harassment: "Harassment or bullying",
    sexual: "Sexual content",
    minor_safety: "Involves a minor",
    spam: "Spam or scam",
    other: "Something else",
  };

/**
 * What the reporter saw, captured on the server when the report was made.
 *
 * - message: `text` is the message, `context` the question it answered.
 * - post: `text` is the post.
 * - comment: `text` is the comment, `postId` the post it is on.
 * - note: `text` is the note.
 * - user: `text` is the bio, `context` the display name.
 *
 * `author` is the username at report time. It is null for a message: the
 * reporter never learns the sender, and moderators see it as `reported`.
 */
export interface ContentReportSnapshot {
  text: string | null;
  context: string | null;
  author: string | null;
  postId?: string;
}

/** One open report in the moderator queue, with the decrypted snapshot. */
export interface ContentReportItem {
  id: string;
  kind: ContentReportKind;
  targetId: string;
  reason: ContentReportReason;
  createdAt: number;
  reporter: { id: string; username: string } | null;
  /** The account behind the content, when it still exists. */
  reported: { id: string; username: string } | null;
  snapshot: ContentReportSnapshot;
}

export interface ContentReportsPage {
  data: ContentReportItem[];
  nextCursor: string | null;
}
