import { describe, expect, it } from "vitest";
import { colorSchemeOverride, parseAppearancePref } from "./appearance-pref";

describe("parseAppearancePref", () => {
  it("keeps a saved light or dark choice", () => {
    expect(parseAppearancePref("light")).toBe("light");
    expect(parseAppearancePref("dark")).toBe("dark");
  });

  it("follows the system when nothing usable was saved", () => {
    expect(parseAppearancePref(null)).toBe("system");
    expect(parseAppearancePref("")).toBe("system");
    expect(parseAppearancePref("Dark")).toBe("system");
  });
});

describe("colorSchemeOverride", () => {
  it("drops the override for system and forces the others", () => {
    expect(colorSchemeOverride("system")).toBe("auto");
    expect(colorSchemeOverride("dark")).toBe("dark");
    expect(colorSchemeOverride("light")).toBe("light");
  });
});
