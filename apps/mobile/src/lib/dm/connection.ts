import {
  CLOSE,
  DM_CLOSED,
  type DmErrorCode,
} from "@umamin/contracts/dm/protocol";
import type { DmThreadItem } from "@umamin/contracts/dm/types";

/** wss:// URL of the DM socket for one peer, from the API's https:// base. */
export function dmSocketUrl(apiUrl: string, username: string): string {
  const base = apiUrl.replace(/\/+$/, "").replace(/^http(s?):\/\//i, "ws$1://");
  return `${base}/api/dm/socket/${encodeURIComponent(username)}`;
}

/** Close codes after which reconnecting can't help. CLOSE.NORMAL is not one:
 *  the room uses it for the 1-hour socket age and for a revoked session, and
 *  the reconnect's upgrade route decides which of the two it was. */
export const FINAL_CLOSE_CODES: ReadonlySet<number> = new Set([
  DM_CLOSED,
  CLOSE.GONE,
  CLOSE.UNAUTHORIZED,
  CLOSE.BAD_FRAME,
  CLOSE.VERSION,
]);

/** The room refused this many sockets in a row for "too many open". */
export const TOO_MANY_LIMIT = 5;

export type CloseOutcome =
  | "reconnect"
  /** Too many sockets for this account, repeatedly. */
  | "busy"
  /** The server speaks a newer protocol than this build. */
  | "outdated"
  /** The session is gone; the app should re-check it. */
  | "signedOut"
  /** Blocked, purged, unknown user, flag off or a bad frame. */
  | "unavailable";

/**
 * What the screen does after the socket closed. `tooMany` counts consecutive
 * CLOSE.TOO_MANY refusals, including this one.
 */
export function closeOutcome(
  code: number,
  willReconnect: boolean,
  tooMany: number,
): CloseOutcome {
  if (code === CLOSE.TOO_MANY && tooMany >= TOO_MANY_LIMIT) return "busy";
  if (code === CLOSE.VERSION) return "outdated";
  if (code === CLOSE.UNAUTHORIZED) return "signedOut";
  if (!willReconnect) return "unavailable";
  return "reconnect";
}

// Same wording as the website's conversation toasts.
const ERROR_COPY: Partial<Record<DmErrorCode | "offline", string>> = {
  rate_limited: "You're sending too fast. Wait a moment and try again.",
  closed: "You can't send messages in this chat right now.",
  offline: "Reconnecting. Try that again in a moment.",
  unavailable: "Something went wrong on our side. Try again in a moment.",
};

export function dmErrorMessage(code: DmErrorCode | "offline"): string {
  return ERROR_COPY[code] ?? "Something went wrong. Try again.";
}

export function dmReportErrorMessage(code: DmErrorCode | "offline"): string {
  if (code === "reported") return "You already reported this message.";
  if (code === "rate_limited") {
    return "You reported this chat recently. Try again later.";
  }
  return "Couldn't send the report. Try again.";
}

/** The second line of a Chats row. */
export function threadPreview(
  thread: Pick<DmThreadItem, "preview" | "lastFromMe">,
): string {
  if (thread.preview === null) return "Message unsent";
  return `${thread.lastFromMe ? "You: " : ""}${thread.preview}`;
}

/** The unread count badge: the API caps the count, so cap the label too. */
export function unreadLabel(unread: number): string | null {
  if (unread <= 0) return null;
  return unread > 99 ? "99+" : String(unread);
}
