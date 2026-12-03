import { describe, expect, it } from "vitest";
import { hasUmaminPro } from "../src/lib/pro";

const at = (iso: string) => new Date(iso);

describe("hasUmaminPro", () => {
  const NOW = at("2026-08-07T12:00:00Z").getTime();

  it("is false for null/undefined/invalid horizons", () => {
    expect(hasUmaminPro(null, NOW)).toBe(false);
    expect(hasUmaminPro(undefined, NOW)).toBe(false);
    expect(hasUmaminPro("not a date", NOW)).toBe(false);
  });

  it("is true only while the horizon is in the future", () => {
    expect(hasUmaminPro(at("2026-08-08T00:00:00Z"), NOW)).toBe(true);
    expect(hasUmaminPro(at("2026-08-01T00:00:00Z"), NOW)).toBe(false);
    // An exactly-expired horizon is not Pro.
    expect(hasUmaminPro(new Date(NOW), NOW)).toBe(false);
  });

  it("accepts the string form JSON deserialization produces", () => {
    expect(hasUmaminPro("2027-01-01T00:00:00.000Z", NOW)).toBe(true);
  });
});
