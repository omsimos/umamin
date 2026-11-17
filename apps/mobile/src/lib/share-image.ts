import type { ContentLabel } from "@umamin/contracts/types";

/**
 * Whether Uma's cover is hiding an item from this viewer right now, the same
 * rule ContentCover renders by. A share image is drawn from data rather than
 * from the screen, so the menu asks this first: content the viewer hasn't
 * revealed never ends up in a picture.
 */
export function isHiddenByCover({
  label,
  isOwn,
  revealed,
  coverDrama = false,
  hideDrama,
}: {
  label: ContentLabel | null | undefined;
  isOwn: boolean;
  // Whether the viewer tapped Show on this item this session.
  revealed: boolean;
  // Private messages cover drama like severe content.
  coverDrama?: boolean;
  // The viewer's setting. Unknown (signed out, not loaded) hides, the
  // website's default.
  hideDrama: boolean | null | undefined;
}): boolean {
  if (!label || isOwn || revealed) return false;
  if (label === "drama" && !coverDrama && hideDrama === false) return false;
  return true;
}

/** "https://www.umamin.link/post/abc" becomes "umamin.link/post/abc". */
export function displayLink(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
}

/**
 * Counts what a share card is still waiting on (its first layout, then each
 * remote image) and resolves `ready` once all of them have settled. Each
 * release runs once, so an image that fires both load and error, or a
 * cleanup after load, can't open the gate early for someone else.
 */
export function createAssetGate() {
  let pending = 0;
  let open = false;
  let resolve: () => void = () => {};
  const ready = new Promise<void>((r) => {
    resolve = r;
  });

  const hold = () => {
    if (open) return () => {};
    pending += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      pending -= 1;
      if (pending === 0 && !open) {
        open = true;
        resolve();
      }
    };
  };

  return { hold, ready, isOpen: () => open };
}

export type AssetGate = ReturnType<typeof createAssetGate>;
