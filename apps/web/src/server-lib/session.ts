import {
  generateSessionToken,
  hashSessionToken,
} from "@umamin/auth/session-token";
import type {
  InsertSession,
  SelectSession,
  SelectUser,
} from "@umamin/db/schema/user";
import { sessionTable, userTable } from "@umamin/db/schema/user";
import { eq, type SQL } from "drizzle-orm";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { LEGACY_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from "./cookies";
import type { Db } from "./db";
import { retryTransientRead } from "./db-retry";
import { clearPushPrefsWithoutDevices } from "./push-devices";
import { forgetWithinRequest, shareWithinRequest } from "./request-scope";

// Session TTL + sliding-renewal window, unchanged from apps/www/lib/session.ts.
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const SESSION_RENEW_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 15;

// Named columns, not the whole tables. A whole-row select lists every column in
// the schema, so a Worker that deploys before its migration would fail every
// signed-in request on a column the session never reads. Add a column here
// only when a consumer of the session user needs it.
const sessionColumns = {
  id: sessionTable.id,
  userId: sessionTable.userId,
  expiresAt: sessionTable.expiresAt,
};

const sessionUserColumns = {
  id: userTable.id,
  username: userTable.username,
  imageUrl: userTable.imageUrl,
  bannerImageUrl: userTable.bannerImageUrl,
  quietMode: userTable.quietMode,
  hideDrama: userTable.hideDrama,
  messageFilter: userTable.messageFilter,
  proUntil: userTable.proUntil,
  points: userTable.points,
  bannedAt: userTable.bannedAt,
  createdAt: userTable.createdAt,
};

export type SessionUser = Pick<SelectUser, keyof typeof sessionUserColumns>;

type ActiveSession = { session: SelectSession; user: SessionUser };

// Lets createSession run inside a caller's own db.transaction (e.g. password
// rotation) without widening validateSessionToken's plain-Db contract.
type DbOrTx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export type SessionValidationResult =
  | ActiveSession
  | { session: null; user: null };

// In-isolate micro-cache (replaces the Redis 60s session cache — plan: KV's
// eventual deletes would SLOW force-logout, so sessions deliberately stay off
// KV). Collapses a burst of authed requests within one isolate; expiry is
// re-checked before serving, and every invalidate* clears the cache.
//
// KNOWN WINDOW — the cache is per-isolate, so `clearMicroCache()` only reaches
// the isolate that handled the mutation. A ban / logout / password change is
// immediate there and on any cold isolate, but another WARM isolate keeps
// serving its cached (pre-ban) entry until the TTL. apps/www's Redis DEL was
// global and therefore instant everywhere; this is a real, bounded regression.
// Kept because the alternative — a KV read per authed request — is both slower
// and, at KV's ~60s propagation, worse than the window it would close.
const MICRO_CACHE_TTL_MS = 12_000;
// Hard cap: an isolate can live for hours and each entry holds the session and
// the session's user columns, so an unbounded Map would grow with every distinct session the
// isolate ever sees. At the TTL above, this is far more than one isolate's
// concurrent working set.
const MICRO_CACHE_MAX_ENTRIES = 500;

// Positive results only — a negative one must never be served from memory (a
// fresh login would keep failing for the TTL).
type CacheEntry = { result: ActiveSession; cachedAt: number };
const microCache = new Map<string, CacheEntry>();

// The micro-cache only holds SETTLED results, so concurrent lookups of the same
// token all miss it and each issues its own Turso read. That happens on every
// page whose loaders run in parallel (the feed's /api/me alongside
// /api/posts). Those loaders share one request, so collapsing them there is
// what makes parallelising them cheaper than serialising them. Separate
// requests never share a pending lookup (see request-scope.ts).
const INFLIGHT_PREFIX = "session:";

function clearMicroCache(): void {
  microCache.clear();
  // A validation started before an invalidation may have already read the row,
  // so its resolved value can still be stale — but dropping it here stops the
  // NEXT caller from joining a lookup that predates the revocation.
  forgetWithinRequest(INFLIGHT_PREFIX);
}

// Drop expired entries, then — if still over the cap — the oldest insertions
// (Map iterates in insertion order, and every write re-inserts at the end).
function pruneMicroCache(now: number): void {
  for (const [id, entry] of microCache) {
    if (now - entry.cachedAt >= MICRO_CACHE_TTL_MS) microCache.delete(id);
  }
  if (microCache.size < MICRO_CACHE_MAX_ENTRIES) return;
  const excess = microCache.size - MICRO_CACHE_MAX_ENTRIES + 1;
  let dropped = 0;
  for (const id of microCache.keys()) {
    if (dropped >= excess) break;
    microCache.delete(id);
    dropped += 1;
  }
}

// Token minting and hashing live in @umamin/auth so both apps share one
// implementation; re-exported because every caller already imports sessions
// from here.
export { generateSessionToken, hashSessionToken };

// Builds the insert without running it, so a caller can batch it with the
// write that creates the user (password signup).
export async function sessionInsert(db: DbOrTx, token: string, userId: string) {
  const session: InsertSession = {
    id: await hashSessionToken(token),
    userId,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  return {
    session: session as SelectSession,
    query: db.insert(sessionTable).values(session),
  };
}

export async function createSession(
  db: DbOrTx,
  token: string,
  userId: string,
): Promise<SelectSession> {
  const { session, query } = await sessionInsert(db, token, userId);
  await query;
  return session;
}

/**
 * Pure session-token validation core (no cookies, no KV). Token → SHA-256 id →
 * Turso join; expiry re-checked (expired rows deleted), banned accounts resolve
 * to no session (full lockout), and a session inside the 15-day renewal window
 * slides its expiry forward. Mirrors apps/www exactly, minus the Redis fast path.
 */
export async function validateSessionToken(
  db: Db,
  token: string,
): Promise<SessionValidationResult> {
  const sessionId = await hashSessionToken(token);

  const now = Date.now();
  const cached = microCache.get(sessionId);
  if (cached && now - cached.cachedAt < MICRO_CACHE_TTL_MS) {
    // Only positive results are ever cached (see below), so `session` is set.
    const { result } = cached;
    if (now < result.session.expiresAt && !result.user.bannedAt) {
      return result;
    }
    // Expired/banned — fall through to a fresh DB check.
    microCache.delete(sessionId);
  }

  return shareWithinRequest(`${INFLIGHT_PREFIX}${sessionId}`, () =>
    loadSession(db, sessionId),
  );
}

async function loadSession(
  db: Db,
  sessionId: string,
): Promise<SessionValidationResult> {
  // Every authed request starts here, so one dropped Turso response would
  // otherwise fail the whole request. Only the read is retried; the expiry
  // delete and renewal below are writes, logged and skipped when they fail.
  const [row] = await retryTransientRead(() =>
    db
      .select({ session: sessionColumns, user: sessionUserColumns })
      .from(sessionTable)
      .leftJoin(userTable, eq(sessionTable.userId, userTable.id))
      .where(eq(sessionTable.id, sessionId))
      .limit(1),
  );

  if (!row?.user) {
    return { session: null, user: null };
  }

  const { session, user } = row;

  if (Date.now() >= session.expiresAt) {
    try {
      await endSessions(db, eq(sessionTable.id, sessionId), session.userId);
    } catch (error) {
      // Housekeeping only: the session is rejected either way, and the
      // cleanup cron or the next request removes the row.
      console.error("[session] expired session delete failed", error);
    }
    return { session: null, user: null };
  }

  // Full lockout — never serve (or cache) a banned account's session.
  if (user.bannedAt) {
    return { session: null, user: null };
  }

  if (Date.now() >= session.expiresAt - SESSION_RENEW_THRESHOLD_MS) {
    const renewedExpiresAt = Date.now() + SESSION_TTL_MS;
    try {
      await db
        .update(sessionTable)
        .set({ expiresAt: renewedExpiresAt })
        .where(eq(sessionTable.id, sessionId));
      session.expiresAt = renewedExpiresAt;
    } catch (error) {
      // The session is still valid; a later request retries the renewal.
      console.error("[session] session renewal failed", error);
    }
  }

  // Cache positive results ONLY: a negative result must never be served from
  // memory (a fresh login would keep failing for the TTL).
  const result = { session, user };
  const cachedAt = Date.now();
  pruneMicroCache(cachedAt);
  microCache.set(sessionId, { result, cachedAt });
  return result;
}

// A native app's push_device row cascades away with the session that
// registered it, so every session delete has to keep the push-prefs rule in
// server-lib/push-devices.ts: the prefs clear runs after the delete, in the
// same batch, and turns push off when that was the user's last device.
async function endSessions(db: Db, which: SQL, userId: string) {
  await db.batch([
    db.delete(sessionTable).where(which),
    clearPushPrefsWithoutDevices(db, eq(userTable.id, userId)),
  ]);
}

export async function invalidateSession(
  db: Db,
  sessionId: string,
  userId: string,
): Promise<void> {
  await endSessions(db, eq(sessionTable.id, sessionId), userId);
  clearMicroCache();
}

// Revoke ALL of a user's sessions (password change / ban) for immediate force-
// logout. The in-isolate cache is cleared wholesale — cheap and guarantees no
// revoked session survives on this isolate.
export async function invalidateUserSessions(
  db: Db,
  userId: string,
): Promise<void> {
  await endSessions(db, eq(sessionTable.userId, userId), userId);
  clearMicroCache();
}

export type SessionSource = "cookie" | "bearer";
export type ResolvedSession = SessionValidationResult & {
  source: SessionSource | null;
};

const NO_SESSION: ResolvedSession = {
  session: null,
  user: null,
  source: null,
};

// Dual-auth resolution (mobile-ready, plan "Mobile-ready adjustments"): a
// bearer token (native app) or the httpOnly session cookie (web). The source is
// returned so CSRF can be skipped for bearer-authed requests (they carry no
// Origin). Bearer wins when both are present (explicit API intent).
function readSessionCredential(
  c: Context,
): { token: string; source: SessionSource } | null {
  const authHeader = c.req.header("authorization");
  const bearer =
    authHeader && /^bearer\s+/i.test(authHeader)
      ? authHeader.replace(/^bearer\s+/i, "").trim()
      : null;
  if (bearer) return { token: bearer, source: "bearer" };

  const token =
    getCookie(c, SESSION_COOKIE_NAME) ??
    (LEGACY_SESSION_COOKIE_NAME !== SESSION_COOKIE_NAME
      ? getCookie(c, LEGACY_SESSION_COOKIE_NAME)
      : undefined) ??
    null;
  return token === null ? null : { token, source: "cookie" };
}

// True when the request carries a session token, valid or not. No DB read.
export function hasSessionCredential(c: Context): boolean {
  return readSessionCredential(c) !== null;
}

// The raw token from an `Authorization: Bearer` header, or null. A cookie is
// never returned, so a route that must not act on a browser's ambient
// credential (the CSRF-exempt native sign-in) can use this safely.
export function readBearerToken(c: Context): string | null {
  const credential = readSessionCredential(c);
  return credential?.source === "bearer" ? credential.token : null;
}

export async function resolveSession(
  c: Context,
  db: Db,
): Promise<ResolvedSession> {
  const credential = readSessionCredential(c);
  if (credential === null) return NO_SESSION;

  const result = await validateSessionToken(db, credential.token);
  return { ...result, source: credential.source };
}

// Test-only: reset / inspect the in-isolate cache.
export function __clearSessionCache(): void {
  clearMicroCache();
}

// Public: callers that revoke sessions inside their own transaction must clear
// the in-isolate cache AFTER commit (clearing before it would let a concurrent
// lookup re-cache the row the transaction is about to delete).
export function clearSessionCache(): void {
  clearMicroCache();
}

export function __sessionCacheSize(): number {
  return microCache.size;
}

export const __MICRO_CACHE_MAX_ENTRIES = MICRO_CACHE_MAX_ENTRIES;
