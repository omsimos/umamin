import type { InfiniteData } from "@tanstack/react-query";
import { GROUP_ACCENTS, GROUP_ICONS } from "@umamin/contracts/group";
import { describe, expect, it } from "vitest";
import {
  GROUP_ACCENT_COLORS,
  GROUP_ICON_SYMBOLS,
  groupAccentColor,
  groupIconSymbol,
  inviteUsername,
  liveMemberCount,
  memberCountLabel,
  removeFromPages,
  sanitizeTagInput,
} from "./groups";

describe("group icon and accent maps", () => {
  it("cover exactly the server allowlists", () => {
    expect(Object.keys(GROUP_ICON_SYMBOLS).sort()).toEqual(
      [...GROUP_ICONS].sort(),
    );
    expect(Object.keys(GROUP_ACCENT_COLORS).sort()).toEqual(
      [...GROUP_ACCENTS].sort(),
    );
  });

  it("falls back for values outside the allowlist", () => {
    expect(groupIconSymbol("unicorn")).toEqual({
      ios: "person.3.fill",
      android: "groups",
    });
    expect(groupIconSymbol("cat")).toBe(GROUP_ICON_SYMBOLS.cat);
    expect(groupAccentColor("teal")).toBeNull();
    expect(groupAccentColor(null)).toBeNull();
    expect(groupAccentColor("sky")).toBe(GROUP_ACCENT_COLORS.sky);
  });
});

describe("sanitizeTagInput", () => {
  it("keeps four uppercase letters or numbers", () => {
    expect(sanitizeTagInput("b-r o!s")).toBe("BROS");
    expect(sanitizeTagInput("abc123")).toBe("ABC1");
  });
});

describe("inviteUsername", () => {
  it("drops a leading @ and spaces", () => {
    expect(inviteUsername("  @josh ")).toBe("josh");
    expect(inviteUsername("josh")).toBe("josh");
  });
});

describe("memberCountLabel", () => {
  it("uses the singular for one", () => {
    expect(memberCountLabel(1)).toBe("1 member");
    expect(memberCountLabel(12)).toBe("12 members");
  });
});

describe("removeFromPages", () => {
  it("drops the row from every page and keeps cursors", () => {
    const data: InfiniteData<{
      data: { id: string }[];
      nextCursor: string | null;
    }> = {
      pageParams: [null, "c1"],
      pages: [
        { data: [{ id: "a" }, { id: "b" }], nextCursor: "c1" },
        { data: [{ id: "b" }, { id: "c" }], nextCursor: null },
      ],
    };
    const next = removeFromPages(data, (row) => row.id === "b");
    expect(next?.pages.map((p) => p.data.map((r) => r.id))).toEqual([
      ["a"],
      ["c"],
    ]);
    expect(next?.pages[0]?.nextCursor).toBe("c1");
    expect(removeFromPages(undefined, () => true)).toBeUndefined();
  });
});

describe("liveMemberCount", () => {
  it("trusts a fully loaded member list over the cached group count", () => {
    // Someone joined, or was removed, after the edge cache stored the group.
    expect(liveMemberCount(1, 2, true)).toBe(2);
    expect(liveMemberCount(3, 2, true)).toBe(2);
  });

  it("keeps the cached count while more members are still to load", () => {
    expect(liveMemberCount(45, 20, false)).toBe(45);
    expect(liveMemberCount(1, 0, false)).toBe(1);
  });
});
