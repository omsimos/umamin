import {
  AVATAR_EDGE,
  AVATAR_MAX_BYTES,
  AVATAR_TARGET_BYTES,
  BANNER_ASPECT,
  BANNER_EDGE,
  BANNER_MAX_BYTES,
  BANNER_TARGET_BYTES,
} from "@umamin/contracts/post-images";

// The sizing rules of apps/web lib/image-compress.ts for profile photos and
// banners, without the canvas. The app encodes with expo-image-manipulator;
// these pick the crop, the sizes to try and which encode to upload.

export type CropRect = {
  originX: number;
  originY: number;
  width: number;
  height: number;
};

export type CompressStep = { edge: number; quality: number };

export type ProfileImageKind = "avatar" | "banner";

export type ImagePreset = {
  aspect: number;
  plan: readonly CompressStep[];
  targetBytes: number;
  maxBytes: number;
};

// Walked in order until an encode lands under the byte target: lower quality
// at full size first, then a smaller edge. Same steps as the website's
// AVATAR_PRESET and BANNER_PRESET.
export const IMAGE_PRESETS: Record<ProfileImageKind, ImagePreset> = {
  avatar: {
    aspect: 1,
    plan: [
      { edge: AVATAR_EDGE, quality: 0.72 },
      { edge: AVATAR_EDGE, quality: 0.62 },
      { edge: 192, quality: 0.62 },
    ],
    targetBytes: AVATAR_TARGET_BYTES,
    maxBytes: AVATAR_MAX_BYTES,
  },
  banner: {
    aspect: BANNER_ASPECT,
    plan: [
      { edge: BANNER_EDGE, quality: 0.72 },
      { edge: BANNER_EDGE, quality: 0.62 },
      { edge: 960, quality: 0.62 },
    ],
    targetBytes: BANNER_TARGET_BYTES,
    maxBytes: BANNER_MAX_BYTES,
  },
};

/** Fit (width, height) inside a square of `edge`, never upscaling. */
export function fitWithin(width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The largest `aspect` (width / height) rectangle inside the image, placed by
 * `position`: 0 is the top or left edge, 1 the bottom or right, 0.5 centered.
 * The picker's own crop step already returns the right shape on Android, so
 * there this is a no-op. iOS only crops squares, so banners need it.
 */
export function cropToAspect(
  width: number,
  height: number,
  aspect: number,
  position = 0.5,
): CropRect {
  const p = Math.min(1, Math.max(0, position));
  if (width / height > aspect) {
    const cropW = Math.round(height * aspect);
    return {
      originX: Math.round((width - cropW) * p),
      originY: 0,
      width: cropW,
      height,
    };
  }
  const cropH = Math.round(width / aspect);
  return {
    originX: 0,
    originY: Math.round((height - cropH) * p),
    width,
    height: cropH,
  };
}

/** True when the crop would cut off less than a pixel on either axis. */
export function isWholeImage(rect: CropRect, width: number, height: number) {
  return width - rect.width < 1 && height - rect.height < 1;
}

/**
 * The first attempt under the byte target, else the smallest one that still
 * fits the hard cap, else null.
 */
export function pickBestAttempt<T extends { size: number }>(
  attempts: readonly T[],
  targetBytes: number,
  maxBytes: number,
): T | null {
  const underTarget = attempts.find((a) => a.size <= targetBytes);
  if (underTarget) return underTarget;
  const smallest = [...attempts].sort((a, b) => a.size - b.size)[0];
  return smallest && smallest.size <= maxBytes ? smallest : null;
}
