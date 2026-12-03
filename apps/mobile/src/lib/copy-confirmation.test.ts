import { describe, expect, it } from "vitest";
import { showsCopyToast } from "./copy-confirmation";

describe("showsCopyToast", () => {
  it("leaves the confirmation to Android 13 and later", () => {
    expect(showsCopyToast("android", 33)).toBe(false);
    expect(showsCopyToast("android", 36)).toBe(false);
  });

  it("confirms on older Android and on iOS, which show nothing", () => {
    expect(showsCopyToast("android", 32)).toBe(true);
    expect(showsCopyToast("ios", "26.1")).toBe(true);
  });

  it("still shows a toast that tells the person what to do next", () => {
    expect(showsCopyToast("android", 36, true)).toBe(true);
  });
});
