import type {
  ContentLabel,
  MessageThreadResponse,
  ThreadEntry,
} from "@umamin/contracts/types";

// Ported from apps/web routes/-inbox/thread-timeline.ts and thread-unread.ts,
// without date-fns. Keep the two in step: the website and the app must agree
// on which side a row sits and when a thread counts as unread.

export type ThreadTimelineItem =
  | { kind: "day"; key: string; label: string }
  | {
      kind: "message";
      key: string;
      content: string;
      // Set only on the receiver's copy of a sender's words (message filter).
      moderation: ContentLabel | null;
      createdAt: Date | null;
      // Display side, already resolved against the viewer's role.
      side: "incoming" | "outgoing";
      // Same side as the row above, within the same day.
      tight: boolean;
      // Last row of its run, which carries the run's timestamp.
      endsRun: boolean;
    };

type DateInput = Date | string | number | null | undefined;

function toDate(value: DateInput): Date | null {
  if (value == null || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

const longDate = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function dayLabel(date: Date, now: Date = new Date()): string {
  if (sameDay(date, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return "Yesterday";
  return longDate.format(date);
}

/**
 * Flattens a thread into rows: the opening message, the legacy first reply
 * (message.reply), then every reply entry, with run grouping and day
 * separators resolved up front.
 */
export function buildThreadTimeline(
  {
    message,
    replies,
    viewerRole,
  }: Pick<MessageThreadResponse, "message" | "replies" | "viewerRole">,
  now: Date = new Date(),
): ThreadTimelineItem[] {
  const viewerIsSender = viewerRole === "sender";

  const raw: {
    key: string;
    content: string;
    moderation: ContentLabel | null;
    fromSender: boolean;
    createdAt: Date | null;
  }[] = [
    {
      key: "content",
      content: message.content,
      moderation: message.moderation ?? null,
      fromSender: true,
      createdAt: toDate(message.createdAt),
    },
  ];

  if (message.reply) {
    raw.push({
      key: "legacy-reply",
      content: message.reply,
      moderation: null,
      fromSender: false,
      // The legacy column has no timestamp of its own. updatedAt is exact
      // only while it's still the newest write; later entries move it.
      createdAt: replies.length === 0 ? toDate(message.updatedAt) : null,
    });
  }

  for (const entry of replies as ThreadEntry[]) {
    raw.push({
      key: entry.id,
      content: entry.content,
      moderation: entry.moderation ?? null,
      fromSender: entry.fromSender,
      createdAt: toDate(entry.createdAt),
    });
  }

  const sideOf = (fromSender: boolean) =>
    fromSender === viewerIsSender ? "outgoing" : "incoming";

  const items: ThreadTimelineItem[] = [];
  let lastDay: Date | null = null;
  let prevSide: "incoming" | "outgoing" | null = null;

  raw.forEach((row, index) => {
    const side = sideOf(row.fromSender);

    let startsDay = false;
    if (row.createdAt && (!lastDay || !sameDay(row.createdAt, lastDay))) {
      // A separator only earns its space once the thread spans days.
      if (lastDay) {
        items.push({
          kind: "day",
          key: `day-${row.key}`,
          label: dayLabel(row.createdAt, now),
        });
        startsDay = true;
      }
      lastDay = row.createdAt;
    }

    const next = raw[index + 1];
    const nextSide = next ? sideOf(next.fromSender) : null;

    items.push({
      kind: "message",
      key: row.key,
      content: row.content,
      moderation: row.moderation,
      createdAt: row.createdAt,
      side,
      tight: !startsDay && prevSide === side,
      endsRun: nextSide !== side,
    });

    prevSide = side;
  });

  return items;
}

/** Unread against the viewer's own watermark (the server strips the other's). */
export function hasUnreadThread(
  lastReplyAt: DateInput,
  readAt: DateInput,
): boolean {
  const last = toDate(lastReplyAt);
  if (!last) return false;
  const read = toDate(readAt);
  if (!read) return true;
  return last.getTime() > read.getTime();
}

/**
 * Who may write next: the receiver can always answer once, and keep going
 * when the sender was signed in; the sender can follow up once the receiver
 * has replied. The server enforces the same rules and says why when it
 * refuses.
 */
export function canReplyInThread(
  thread: Pick<MessageThreadResponse, "viewerRole" | "threadable"> & {
    message: { reply?: string | null };
  },
): boolean {
  return thread.viewerRole === "receiver"
    ? thread.threadable || !thread.message.reply
    : Boolean(thread.message.reply);
}
