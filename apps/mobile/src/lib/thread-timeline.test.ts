import type { MessageThreadResponse } from "@umamin/contracts/types";
import { describe, expect, it } from "vitest";
import {
  buildThreadTimeline,
  canReplyInThread,
  dayLabel,
  hasUnreadThread,
} from "./thread-timeline";

const NOW = new Date(2026, 10, 17, 15, 0);

function thread(
  overrides: Partial<MessageThreadResponse["message"]> = {},
  replies: MessageThreadResponse["replies"] = [],
  viewerRole: MessageThreadResponse["viewerRole"] = "receiver",
) {
  return {
    viewerRole,
    replies,
    message: {
      content: "hello",
      reply: null,
      createdAt: new Date(2026, 10, 17, 9, 0),
      updatedAt: new Date(2026, 10, 17, 9, 0),
      moderation: null,
      ...overrides,
    } as MessageThreadResponse["message"],
  };
}

function messages(items: ReturnType<typeof buildThreadTimeline>) {
  return items.filter((i) => i.kind === "message");
}

describe("buildThreadTimeline", () => {
  it("puts the sender's words on the right side for each viewer", () => {
    const asReceiver = messages(buildThreadTimeline(thread(), NOW));
    const asSender = messages(
      buildThreadTimeline(thread({}, [], "sender"), NOW),
    );
    expect(asReceiver[0]?.side).toBe("incoming");
    expect(asSender[0]?.side).toBe("outgoing");
  });

  it("orders the legacy reply before reply entries and groups runs", () => {
    const items = messages(
      buildThreadTimeline(
        thread({ reply: "first answer" }, [
          {
            id: "r1",
            content: "follow-up",
            fromSender: true,
            createdAt: new Date(2026, 10, 17, 10, 0),
          },
          {
            id: "r2",
            content: "another",
            fromSender: true,
            createdAt: new Date(2026, 10, 17, 10, 1),
          },
        ]),
        NOW,
      ),
    );
    expect(items.map((i) => i.key)).toEqual([
      "content",
      "legacy-reply",
      "r1",
      "r2",
    ]);
    expect(items.map((i) => i.side)).toEqual([
      "incoming",
      "outgoing",
      "incoming",
      "incoming",
    ]);
    expect(items[3]?.tight).toBe(true);
    expect(items[2]?.endsRun).toBe(false);
    expect(items[3]?.endsRun).toBe(true);
  });

  it("drops the legacy reply's time once newer entries moved updatedAt", () => {
    const items = messages(
      buildThreadTimeline(
        thread(
          {
            reply: "answer",
            updatedAt: new Date(2026, 10, 17, 12, 0),
          },
          [
            {
              id: "r1",
              content: "x",
              fromSender: true,
              createdAt: new Date(2026, 10, 17, 12, 0),
            },
          ],
        ),
        NOW,
      ),
    );
    expect(items[1]?.createdAt).toBeNull();
  });

  it("adds a day separator only once the thread spans days", () => {
    const sameDay = buildThreadTimeline(thread({ reply: "a" }), NOW);
    expect(sameDay.some((i) => i.kind === "day")).toBe(false);

    const spans = buildThreadTimeline(
      thread({ createdAt: new Date(2026, 10, 15, 9, 0) }, [
        {
          id: "r1",
          content: "x",
          fromSender: false,
          createdAt: new Date(2026, 10, 17, 9, 0),
        },
      ]),
      NOW,
    );
    const day = spans.find((i) => i.kind === "day");
    expect(day?.kind === "day" && day.label).toBe("Today");
  });
});

describe("dayLabel", () => {
  it("names today and yesterday and dates the rest", () => {
    expect(dayLabel(new Date(2026, 10, 17, 1), NOW)).toBe("Today");
    expect(dayLabel(new Date(2026, 10, 16, 23), NOW)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 10, 1), NOW)).toBe("Nov 1, 2026");
  });
});

describe("hasUnreadThread", () => {
  it("compares the newest reply with the viewer's watermark", () => {
    expect(hasUnreadThread(null, null)).toBe(false);
    expect(hasUnreadThread("2026-11-17T10:00:00Z", null)).toBe(true);
    expect(
      hasUnreadThread("2026-11-17T10:00:00Z", "2026-11-17T09:00:00Z"),
    ).toBe(true);
    expect(
      hasUnreadThread("2026-11-17T10:00:00Z", "2026-11-17T10:00:00Z"),
    ).toBe(false);
  });
});

describe("canReplyInThread", () => {
  it("lets the receiver answer once, and continue only when threadable", () => {
    expect(
      canReplyInThread({
        viewerRole: "receiver",
        threadable: false,
        message: { reply: null },
      }),
    ).toBe(true);
    expect(
      canReplyInThread({
        viewerRole: "receiver",
        threadable: false,
        message: { reply: "done" },
      }),
    ).toBe(false);
    expect(
      canReplyInThread({
        viewerRole: "receiver",
        threadable: true,
        message: { reply: "done" },
      }),
    ).toBe(true);
  });

  it("makes the sender wait for the first reply", () => {
    expect(
      canReplyInThread({
        viewerRole: "sender",
        threadable: true,
        message: { reply: null },
      }),
    ).toBe(false);
    expect(
      canReplyInThread({
        viewerRole: "sender",
        threadable: true,
        message: { reply: "hi" },
      }),
    ).toBe(true);
  });
});
