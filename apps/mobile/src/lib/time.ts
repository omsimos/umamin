const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

function toMs(date: Date | string | number): number {
  return date instanceof Date ? date.getTime() : new Date(date).getTime();
}

/**
 * "just now", "5m", "3h", "2d", "4mo", "1y": the website's shortTimeAgo,
 * without date-fns. API dates arrive as ISO strings.
 */
export function shortTimeAgo(
  date: Date | string | number | null | undefined,
  now = Date.now(),
): string {
  if (date == null) return "";
  const ms = toMs(date);
  if (Number.isNaN(ms)) return "";
  const diff = Math.max(0, now - ms);
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  if (diff < MONTH) return `${Math.floor(diff / DAY)}d`;
  if (diff < YEAR) return `${Math.floor(diff / MONTH)}mo`;
  return `${Math.floor(diff / YEAR)}y`;
}

/** "3h", "2d" until a future date (poll endings), or "" once it's past. */
export function shortTimeUntil(
  date: Date | string | number | null | undefined,
  now = Date.now(),
): string {
  if (date == null) return "";
  const ms = toMs(date);
  if (Number.isNaN(ms) || ms <= now) return "";
  const diff = ms - now;
  if (diff < HOUR) return `${Math.max(1, Math.ceil(diff / MINUTE))}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  return `${Math.floor(diff / DAY)}d`;
}
