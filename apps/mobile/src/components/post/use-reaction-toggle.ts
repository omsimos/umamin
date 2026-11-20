import { useCallback, useEffect, useRef, useState } from "react";
import { actionError } from "@/lib/api";

export type ReactionState = { on: boolean; count: number };

// What the like and repost actions answer. A no-op (the row was already in
// the target state) carries the server's count, since the client's was stale.
type ToggleResult = { success: true; count?: number } | { error: string };

/**
 * An optimistic on/off counter (like, repost, comment like). Taps flip the UI
 * at once; requests go one at a time and fast double taps collapse into the
 * final state, so the server never sees a like and unlike race.
 */
export function useReactionToggle({
  on,
  count,
  request,
  onConfirmed,
  onError,
}: {
  on: boolean;
  count: number;
  request: (next: boolean) => Promise<ToggleResult>;
  // The settled state, for patching other caches and toasts.
  onConfirmed?: (state: ReactionState, noop: boolean) => void;
  onError?: (message: string) => void;
}) {
  const [state, setState] = useState<ReactionState>({ on, count });
  const confirmed = useRef<ReactionState>({ on, count });
  const desired = useRef(on);
  const inFlight = useRef(false);

  // Follow the cache when nothing is pending (a refetch, or another screen
  // liking the same post).
  useEffect(() => {
    if (inFlight.current) return;
    confirmed.current = { on, count };
    desired.current = on;
    // Keep the same object when nothing changed, so mounting a row (or a
    // refetch that returns the same numbers) doesn't render it a second time.
    setState((s) => (s.on === on && s.count === count ? s : { on, count }));
  }, [on, count]);

  const flush = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    let noop = false;
    try {
      while (desired.current !== confirmed.current.on) {
        const target = desired.current;
        const res = await request(target);
        const error = actionError(res);
        if (error) {
          desired.current = confirmed.current.on;
          setState(confirmed.current);
          onError?.(error);
          return;
        }
        const serverCount =
          res && "count" in res && typeof res.count === "number"
            ? res.count
            : undefined;
        noop = serverCount !== undefined;
        confirmed.current = {
          on: target,
          count:
            serverCount ??
            Math.max(0, confirmed.current.count + (target ? 1 : -1)),
        };
      }
      setState(confirmed.current);
      onConfirmed?.(confirmed.current, noop);
    } finally {
      inFlight.current = false;
    }
  }, [request, onConfirmed, onError]);

  const toggle = useCallback(() => {
    const nextOn = !desired.current;
    desired.current = nextOn;
    setState((s) => ({
      on: nextOn,
      count: Math.max(0, s.count + (nextOn ? 1 : -1)),
    }));
    void flush();
    return nextOn;
  }, [flush]);

  return { ...state, toggle };
}
