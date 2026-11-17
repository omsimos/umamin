import { describe, expect, it } from "vitest";
import {
  cropToAspect,
  fitWithin,
  IMAGE_PRESETS,
  isWholeImage,
  pickBestAttempt,
} from "./image-plan";

describe("cropToAspect", () => {
  it("takes a centered 3:1 strip from a portrait photo", () => {
    expect(cropToAspect(1200, 1600, 3)).toEqual({
      originX: 0,
      originY: 600,
      width: 1200,
      height: 400,
    });
  });

  it("moves the strip with the position", () => {
    expect(cropToAspect(1200, 1600, 3, 0).originY).toBe(0);
    expect(cropToAspect(1200, 1600, 3, 1).originY).toBe(1200);
    // Out-of-range positions clamp instead of cropping outside the image.
    expect(cropToAspect(1200, 1600, 3, 4).originY).toBe(1200);
  });

  it("crops the sides of an image wider than the aspect", () => {
    expect(cropToAspect(4000, 1000, 3)).toEqual({
      originX: 500,
      originY: 0,
      width: 3000,
      height: 1000,
    });
  });

  it("center-crops a square for the avatar", () => {
    expect(cropToAspect(800, 600, 1)).toEqual({
      originX: 100,
      originY: 0,
      width: 600,
      height: 600,
    });
  });

  it("leaves an image that already has the aspect whole", () => {
    const rect = cropToAspect(1500, 500, 3);
    expect(isWholeImage(rect, 1500, 500)).toBe(true);
    expect(isWholeImage(cropToAspect(1500, 600, 3), 1500, 600)).toBe(false);
  });
});

describe("fitWithin", () => {
  it("scales the long side down to the edge and never up", () => {
    expect(fitWithin(3000, 1000, 1200)).toEqual({ width: 1200, height: 400 });
    expect(fitWithin(100, 50, 1200)).toEqual({ width: 100, height: 50 });
  });
});

describe("pickBestAttempt", () => {
  const { targetBytes, maxBytes } = IMAGE_PRESETS.avatar;

  it("takes the first encode under the target", () => {
    const attempts = [
      { id: "a", size: targetBytes + 1 },
      { id: "b", size: targetBytes - 1 },
      { id: "c", size: 10 },
    ];
    expect(pickBestAttempt(attempts, targetBytes, maxBytes)?.id).toBe("b");
  });

  it("falls back to the smallest encode under the hard cap", () => {
    const attempts = [
      { id: "a", size: maxBytes - 1 },
      { id: "b", size: targetBytes + 5 },
    ];
    expect(pickBestAttempt(attempts, targetBytes, maxBytes)?.id).toBe("b");
  });

  it("gives up when every encode is over the cap", () => {
    expect(
      pickBestAttempt([{ size: maxBytes + 1 }], targetBytes, maxBytes),
    ).toBeNull();
  });
});
