import { describe, expect, it } from "vitest";
import { checkComposer, remainingLabel } from "./composer";

const draft = (over: Partial<Parameters<typeof checkComposer>[0]> = {}) => ({
  content: "",
  images: { ready: 0, busy: 0, failed: 0 },
  poll: null,
  ...over,
});

describe("checkComposer", () => {
  it("needs text or an image", () => {
    expect(checkComposer(draft())).toEqual({ ok: false, reason: "empty" });
    expect(checkComposer(draft({ content: "   " }))).toEqual({
      ok: false,
      reason: "empty",
    });
    expect(checkComposer(draft({ content: "hi" }))).toEqual({ ok: true });
    expect(
      checkComposer(draft({ images: { ready: 1, busy: 0, failed: 0 } })),
    ).toEqual({ ok: true });
  });

  it("rejects text over 500 characters after trimming", () => {
    expect(checkComposer(draft({ content: "a".repeat(501) })).ok).toBe(false);
    expect(checkComposer(draft({ content: ` ${"a".repeat(500)} ` })).ok).toBe(
      true,
    );
  });

  it("waits for uploads and blocks on a failed image", () => {
    expect(
      checkComposer(
        draft({ content: "x", images: { ready: 1, busy: 1, failed: 0 } }),
      ),
    ).toEqual({ ok: false, reason: "uploading" });
    expect(
      checkComposer(
        draft({ content: "x", images: { ready: 1, busy: 0, failed: 1 } }),
      ),
    ).toEqual({ ok: false, reason: "failed-image" });
  });

  it("needs a question and two distinct options for a poll", () => {
    expect(checkComposer(draft({ poll: { options: ["a", "b"] } }))).toEqual({
      ok: false,
      reason: "poll-question",
    });
    expect(
      checkComposer(
        draft({ content: "q?", poll: { options: ["Yes", "yes "] } }),
      ),
    ).toEqual({ ok: false, reason: "poll-options" });
    expect(
      checkComposer(
        draft({ content: "q?", poll: { options: ["Yes", "No", ""] } }),
      ),
    ).toEqual({ ok: true });
  });
});

describe("remainingLabel", () => {
  it("shows the count only near the limit", () => {
    expect(remainingLabel("a".repeat(400))).toBeNull();
    expect(remainingLabel("a".repeat(450))).toBe("50");
    expect(remainingLabel("a".repeat(505))).toBe("-5");
  });
});
