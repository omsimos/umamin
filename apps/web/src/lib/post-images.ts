import { publicImageUrl } from "@umamin/contracts/post-images";

export * from "@umamin/contracts/post-images";

// Build-time R2 public base for the browser bundle. Server callers pass
// `env.R2_PUBLIC_URL` explicitly; client components read it from the inlined
// Vite env so they don't have to thread the base through every render.
export const CLIENT_R2_PUBLIC_URL = import.meta.env.VITE_R2_PUBLIC_URL ?? null;

// Client convenience over publicImageUrl bound to the build-time base.
export function clientImageUrl(key: string) {
  return publicImageUrl(CLIENT_R2_PUBLIC_URL, key);
}
