import type { NotificationItem } from "@umamin/contracts/types";

// Push payloads and notification rows carry website paths (`/inbox/abc`,
// `/inbox?tab=sent`). The app's routes use the same paths, so most map
// straight across; this module is the allowlist that decides which ones the
// app can open and drops the rest to the Activity tab.

const FALLBACK = "/notifications";

// Ids and usernames are short url-safe tokens. Anything else in a segment is
// either a malformed payload or not ours to route.
const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;

const SITE_HOSTS = new Set([
  "www.umamin.link",
  "umamin.link",
  "dev.umamin.link",
]);

const INBOX_TABS = new Set(["received", "sent", "chats"]);

// Top-level paths that are a whole screen with no parameters.
const PLAIN = new Set(["/notifications", "/notes", "/feed", "/leaderboard"]);

function splitUrl(
  input: string,
): { path: string; params: URLSearchParams } | null {
  const value = input.trim();
  if (!value) return null;

  let pathAndQuery = value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    // umamin://inbox/abc puts "inbox" in the host slot.
    if (url.protocol === "umamin:") {
      pathAndQuery = `/${url.host}${url.pathname}${url.search}`;
    } else if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      SITE_HOSTS.has(url.hostname)
    ) {
      pathAndQuery = `${url.pathname}${url.search}`;
    } else {
      return null;
    }
  }

  if (!pathAndQuery.startsWith("/")) return null;
  const [beforeHash] = pathAndQuery.split("#");
  const [rawPath, query = ""] = beforeHash.split("?");
  const path = rawPath.replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
  return { path, params: new URLSearchParams(query) };
}

function decodeSegment(segment: string): string | null {
  let value: string;
  try {
    value = decodeURIComponent(segment);
  } catch {
    return null;
  }
  // Profile links may carry the handle as @name (or %40name).
  if (value.startsWith("@")) value = value.slice(1);
  return SEGMENT.test(value) ? value : null;
}

/**
 * The app route for a website URL or path from a push payload or a link.
 * Returns null for paths the app deliberately leaves alone (Umamin Chat),
 * and the Activity tab for anything it doesn't recognize.
 */
export function appRouteForUrl(
  input: string | null | undefined,
): string | null {
  if (typeof input !== "string") return FALLBACK;
  const parsed = splitUrl(input);
  if (!parsed) return FALLBACK;
  const { path, params } = parsed;

  // The app doesn't include Umamin Chat.
  if (path === "/chat" || path.startsWith("/chat/")) return null;

  if (PLAIN.has(path)) return path;

  const segments = path.split("/").filter(Boolean);
  const [head, ...rest] = segments;

  if (head === "inbox") {
    if (rest.length === 0) {
      const tab = params.get("tab");
      return tab && INBOX_TABS.has(tab) ? `/inbox?tab=${tab}` : "/inbox";
    }
    if (rest.length === 1) {
      const id = decodeSegment(rest[0]);
      return id ? `/inbox/${id}` : FALLBACK;
    }
    if (rest.length === 2 && rest[0] === "chats") {
      const username = decodeSegment(rest[1]);
      return username ? `/inbox/chats/${username}` : "/inbox?tab=chats";
    }
    return FALLBACK;
  }

  if (
    rest.length === 1 &&
    (head === "user" || head === "post" || head === "groups" || head === "to")
  ) {
    const value = decodeSegment(rest[0]);
    return value ? `/${head}/${value}` : FALLBACK;
  }

  return FALLBACK;
}

/**
 * Where tapping a row in the Activity tab goes, the same targets as the
 * website's notification card and the push payloads. Null when there's
 * nowhere useful to go (a follow from a deleted account).
 */
export function notificationPath(
  n: Pick<NotificationItem, "type" | "targetId" | "actor">,
): string | null {
  switch (n.type) {
    case "like":
    case "comment":
    case "vote":
      return n.targetId ? `/post/${n.targetId}` : null;
    case "follow":
      return n.actor ? `/user/${n.actor.username}` : null;
    case "message":
      return "/inbox";
    case "reply":
      return n.targetId ? `/inbox/${n.targetId}` : "/inbox?tab=sent";
    case "thread":
      return n.targetId ? `/inbox/${n.targetId}` : "/inbox";
    case "group_join":
    case "group_invite":
    case "group_request":
    case "group_accept":
    case "group_mention":
      return n.targetId ? `/groups/${n.targetId}` : null;
    default:
      return null;
  }
}
