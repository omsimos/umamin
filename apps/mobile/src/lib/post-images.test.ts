import { describe, expect, it } from "vitest";
import {
  fitWithin,
  pickBestAttempt,
  r2PublicBase,
  singleImageRatio,
} from "./post-images";

describe("r2PublicBase", () => {
  it("uses the production CDN only for the production API", () => {
    expect(r2PublicBase("https://www.umamin.app")).toBe(
      "https://umamin-cdn.omsimos.org",
    );
    expect(r2PublicBase("https://www.umamin.link")).toBe(
      "https://umamin-cdn.omsimos.org",
    );
    expect(r2PublicBase("https://umamin.link/")).toBe(
      "https://umamin-cdn.omsimos.org",
    );
    expect(r2PublicBase("https://dev.umamin.link")).toBe(
      "https://umamin-dev-cdn.omsimos.org",
    );
    expect(r2PublicBase("http://192.168.1.4:5173")).toBe(
      "https://umamin-dev-cdn.omsimos.org",
    );
  });

  it("prefers an explicit override, without a trailing slash", () => {
    expect(r2PublicBase("https://www.umamin.link", "https://cdn.test/")).toBe(
      "https://cdn.test",
    );
  });
});

describe("fitWithin", () => {
  it("scales the long edge down and never up", () => {
    expect(fitWithin(4000, 3000, 768)).toEqual({ width: 768, height: 576 });
    expect(fitWithin(300, 600, 768)).toEqual({ width: 300, height: 600 });
  });
});

describe("pickBestAttempt", () => {
  it("takes the first attempt under the target", () => {
    expect(
      pickBestAttempt([{ size: 500 }, { size: 200 }, { size: 100 }], 250, 1000),
    ).toEqual({ size: 200 });
  });

  it("falls back to the smallest under the cap, or null", () => {
    expect(pickBestAttempt([{ size: 900 }, { size: 700 }], 250, 1000)).toEqual({
      size: 700,
    });
    expect(pickBestAttempt([{ size: 2000 }], 250, 1000)).toBeNull();
  });
});

describe("singleImageRatio", () => {
  it("clamps very tall and very wide images", () => {
    expect(singleImageRatio(100, 1000)).toBe(0.8);
    expect(singleImageRatio(4000, 100)).toBe(1.91);
    expect(singleImageRatio(1200, 1000)).toBe(1.2);
  });
});
