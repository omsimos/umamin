import { isCancelledError } from "@tanstack/react-query";

/** How a pull-to-refresh ended, as the hook saw it. */
export type RefreshOutcome =
  | { kind: "settled"; value: unknown }
  | { kind: "threw"; error: unknown }
  | { kind: "offline" };

export const REFRESH_FAILED_MESSAGE =
  "Couldn't refresh. Check your connection and try again.";

/**
 * Whether a finished pull-to-refresh should say it failed.
 *
 * `refetch()` never throws: a failed refetch resolves with `isError` set and
 * the old data kept. A screen that refreshes several queries resolves with an
 * array of those results. `refetchQueries` and `invalidateQueries` resolve
 * with nothing and only reject when called with `throwOnError: true`.
 *
 * Offline says nothing, because the offline banner already explains it. A
 * cancelled fetch says nothing either: something newer replaced it.
 */
export function refreshFailed(outcome: RefreshOutcome, online: boolean) {
  if (!online) return false;
  switch (outcome.kind) {
    case "offline":
      return false;
    case "threw":
      return !isCancelledError(outcome.error);
    case "settled":
      return hasError(outcome.value);
  }
}

function hasError(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasError);
  if (typeof value !== "object" || value === null) return false;
  // A query result has `isError`; a query's state only has `status`.
  return (
    ("isError" in value && value.isError === true) ||
    ("status" in value && value.status === "error")
  );
}
