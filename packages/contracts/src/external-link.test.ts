import { describe, expect, it, vi } from "vitest";
import { analyzeExternalUrl } from "./external-link";

describe("analyzeExternalUrl", () => {
  it("passes a plain https link with no risks", () => {
    expect(analyzeExternalUrl("https://example.com/a?b=1")).toEqual({
      hostname: "example.com",
      risks: [],
    });
  });

  it("flags http, raw IPs and shorteners", () => {
    expect(analyzeExternalUrl("http://1.2.3.4/x")?.risks).toEqual([
      "insecure",
      "ip",
    ]);
    expect(analyzeExternalUrl("https://www.bit.ly/abc")?.risks).toEqual([
      "shortener",
    ]);
  });

  it("flags look-alike hostnames whether or not the runtime converts them", () => {
    expect(analyzeExternalUrl("https://xn--pple-43d.com")?.risks).toEqual([
      "punycode",
    ]);
    // Node's URL converts this to xn--; React Native's leaves the Unicode.
    // Either way the link is flagged.
    expect(analyzeExternalUrl("https://аpple.com")?.risks).toEqual([
      "punycode",
    ]);
  });

  it("flags a raw Unicode or bracketed IPv6 hostname (React Native's URL)", () => {
    // React Native's URL getters are regexes over the input: no IDN
    // conversion and brackets kept.
    class RawUrl {
      readonly protocol: string;
      readonly hostname: string;
      constructor(href: string) {
        const m = /^([a-z]+:)\/\/([^/:?#]+|\[[^\]]+\])/i.exec(href);
        if (!m) throw new TypeError("Invalid URL");
        this.protocol = m[1];
        this.hostname = m[2];
      }
    }
    vi.stubGlobal("URL", RawUrl);
    try {
      expect(analyzeExternalUrl("https://аpple.com")?.risks).toEqual([
        "punycode",
      ]);
      expect(analyzeExternalUrl("https://[::1]/x")?.risks).toEqual(["ip"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns null for a string that isn't a URL", () => {
    expect(analyzeExternalUrl("not a url")).toBeNull();
  });
});
