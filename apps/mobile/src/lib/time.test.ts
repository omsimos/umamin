import { describe, expect, it } from "vitest";
import { shortTimeAgo, shortTimeUntil } from "./time";

const now = Date.UTC(2026, 10, 17, 12, 0, 0);
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("shortTimeAgo", () => {
  it.each([
    [ago(20_000), "just now"],
    [ago(5 * 60_000), "5m"],
    [ago(3 * 3_600_000), "3h"],
    [ago(2 * 86_400_000), "2d"],
    [ago(65 * 86_400_000), "2mo"],
    [ago(400 * 86_400_000), "1y"],
  ])("formats %s as %s", (iso, expected) => {
    expect(shortTimeAgo(iso, now)).toBe(expected);
  });

  it("renders nothing for a bad or missing date", () => {
    expect(shortTimeAgo("not a date", now)).toBe("");
    expect(shortTimeAgo(null, now)).toBe("");
  });
});

describe("shortTimeUntil", () => {
  it("counts down and stops at the deadline", () => {
    expect(shortTimeUntil(now + 90 * 60_000, now)).toBe("1h");
    expect(shortTimeUntil(now + 30_000, now)).toBe("1m");
    expect(shortTimeUntil(now - 1, now)).toBe("");
  });
});
