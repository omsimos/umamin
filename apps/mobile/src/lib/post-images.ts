import {
  MAX_IMAGE_BYTES,
  MAX_IMAGE_EDGE,
  publicImageUrl,
  TARGET_IMAGE_BYTES,
} from "@umamin/contracts/post-images";
import type { PostImageDisplay } from "@umamin/contracts/types";
import { API_URL } from "./config";

// Post images come back as R2 keys, served from the CDN in front of the
// bucket (VITE_R2_PUBLIC_URL on the website). The app picks the bucket that
// matches the API it talks to, so a staging build shows staging uploads.
// EXPO_PUBLIC_R2_PUBLIC_URL overrides it.
const PROD_CDN = "https://umamin-cdn.omsimos.org";
// Production answers on umamin.app and, during the move, umamin.link.
const PRODUCTION_HOSTS = new Set([
  "www.umamin.app",
  "umamin.app",
  "www.umamin.link",
  "umamin.link",
]);
const DEV_CDN = "https://umamin-dev-cdn.omsimos.org";

export function r2PublicBase(apiUrl: string, override?: string | null): string {
  if (override) return override.replace(/\/+$/, "");
  const host = apiUrl.replace(/^https?:\/\//, "").split(/[/:]/)[0];
  return PRODUCTION_HOSTS.has(host) ? PROD_CDN : DEV_CDN;
}

export const R2_PUBLIC_URL = r2PublicBase(
  API_URL,
  process.env.EXPO_PUBLIC_R2_PUBLIC_URL,
);

export function postImageUri(image: PostImageDisplay): string {
  return image.previewUrl ?? publicImageUrl(R2_PUBLIC_URL, image.key);
}

// The website's COMPRESSION_PLAN (apps/web lib/image-compress.ts): crush
// quality at full size first, then trade resolution.
export const COMPRESSION_PLAN: ReadonlyArray<{
  edge: number;
  quality: number;
}> = [
  { edge: MAX_IMAGE_EDGE, quality: 0.72 },
  { edge: MAX_IMAGE_EDGE, quality: 0.62 },
  { edge: 640, quality: 0.62 },
];

/** Fits (width, height) inside a square of `edge`, never upscaling. */
export function fitWithin(width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The first attempt under the byte target, else the smallest one that still
 * fits the server's cap, else null.
 */
export function pickBestAttempt<T extends { size: number }>(
  attempts: T[],
  targetBytes = TARGET_IMAGE_BYTES,
  maxBytes = MAX_IMAGE_BYTES,
): T | null {
  const underTarget = attempts.find((a) => a.size <= targetBytes);
  if (underTarget) return underTarget;
  const smallest = [...attempts].sort((a, b) => a.size - b.size)[0];
  return smallest && smallest.size <= maxBytes ? smallest : null;
}

/**
 * A lone image keeps its own shape between slightly tall and wide, like the
 * website's feed, so one post can't fill the screen.
 */
export function singleImageRatio(width: number, height: number) {
  if (width <= 0 || height <= 0) return 1;
  return Math.min(Math.max(width / height, 0.8), 1.91);
}
