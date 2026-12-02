import { sessionTable, userTable } from "@umamin/db/schema/user";
import { aesDecrypt, aesEncrypt } from "@umamin/encryption";
import { and, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { AppBindings } from "../server-lib/context";
import { extractClientIp, rateLimitKeyForIp } from "../server-lib/ip";
import { captureRequestException } from "../server-lib/posthog";
import {
  clearSessionCache,
  createSession,
  generateSessionToken,
  resolveSession,
} from "../server-lib/session";
import { setSessionCookie } from "../server-lib/session-cookie";
import { ctxDb } from "./actions/_shared";

// Moving the website from www.umamin.link to www.umamin.app. Session cookies
// are host-only, so without this every signed-in person would arrive signed
// out, and the site has no password reset.
//
// 1. The umamin.link zone redirects page visits on www.umamin.link to
//    /api/session/handoff/<path> on the same host. /api/* is exempt from that
//    redirect, so this route still runs there and still gets the cookie.
// 2. handoff: a page visit with a valid session gets a ticket and goes to
//    www.umamin.app/api/session/claim. Anything else goes straight to the same
//    path on www.umamin.app.
// 3. claim: the ticket is traded for a new session there, once.
//
// The ticket is AES-GCM encrypted and never holds the session token. It lasts
// a minute, and claiming it deletes the old session, so it works only once.
// It's bound to the browser's IP prefix and user agent: a ticket someone sends
// to another person (to sign them into the sender's account) doesn't match,
// and the person just lands signed out.

export const OLD_HOST = "www.umamin.link";
export const NEW_HOST = "www.umamin.app";
const NEW_ORIGIN = `https://${NEW_HOST}`;
const TICKET_TTL_MS = 60_000;

type Ticket = { v: 1; sid: string; uid: string; exp: number; bind: string };

/** A same-site path to land on, or "/" for anything that could leave it. */
export function safeNext(raw: string): string {
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/";
  }
  // Never land on the handoff itself, which would loop.
  if (raw.startsWith("/api/session/")) return "/";
  return raw;
}

async function browserBinding(c: Context): Promise<string> {
  const ip = rateLimitKeyForIp(extractClientIp((n) => c.req.header(n)));
  const ua = c.req.header("user-agent") ?? "";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${ip}\n${ua}`),
  );
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// Only a top-level page load moves a session. Images, scripts and fetches a
// stale page still makes to the old host must not each mint a ticket.
function isPageVisit(c: Context): boolean {
  const mode = c.req.header("sec-fetch-mode");
  if (mode) return mode === "navigate";
  return (c.req.header("accept") ?? "").includes("text/html");
}

function goTo(c: Context, url: string, permanent: boolean) {
  c.header("Cache-Control", "no-store");
  return c.redirect(url, permanent ? 301 : 302);
}

/** The path and query after /api/session/handoff, as the page to land on. */
function nextFromHandoffUrl(url: URL): string {
  const rest = url.pathname.slice("/api/session/handoff".length) || "/";
  return safeNext(`${rest}${url.search}`);
}

export const sessionHandoffApp = new Hono<AppBindings>()
  .get("/session/handoff/*", async (c) => {
    const url = new URL(c.req.url);
    const next = nextFromHandoffUrl(url);
    const fallback = `${NEW_ORIGIN}${next}`;
    if (url.host !== OLD_HOST || !isPageVisit(c)) {
      return goTo(c, fallback, true);
    }

    try {
      const { session, user, source } = await resolveSession(c, ctxDb(c));
      if (!session || !user || source !== "cookie") {
        return goTo(c, fallback, true);
      }
      const ticket: Ticket = {
        v: 1,
        sid: session.id,
        uid: user.id,
        exp: Date.now() + TICKET_TTL_MS,
        bind: await browserBinding(c),
      };
      const sealed = await aesEncrypt(JSON.stringify(ticket));
      const claim = new URL(`${NEW_ORIGIN}/api/session/claim`);
      claim.searchParams.set("t", sealed);
      claim.searchParams.set("next", next);
      return goTo(c, claim.toString(), false);
    } catch (err) {
      // A failed handoff must still move the person to the new site.
      captureRequestException(c, err, { properties: { phase: "handoff" } });
      return goTo(c, fallback, false);
    }
  })
  .get("/session/claim", async (c) => {
    const url = new URL(c.req.url);
    const next = safeNext(url.searchParams.get("next") ?? "/");
    const landing = `${NEW_ORIGIN}${next}`;
    const sealed = url.searchParams.get("t");
    if (url.host !== NEW_HOST || !sealed) return goTo(c, landing, false);

    let ticket: Ticket;
    try {
      ticket = JSON.parse(await aesDecrypt(sealed)) as Ticket;
    } catch {
      return goTo(c, landing, false);
    }
    if (
      ticket.v !== 1 ||
      typeof ticket.sid !== "string" ||
      typeof ticket.uid !== "string" ||
      !(ticket.exp > Date.now()) ||
      ticket.bind !== (await browserBinding(c))
    ) {
      return goTo(c, landing, false);
    }

    try {
      const db = ctxDb(c);
      const [owner] = await db
        .select({ bannedAt: userTable.bannedAt })
        .from(userTable)
        .where(eq(userTable.id, ticket.uid))
        .limit(1);
      if (!owner || owner.bannedAt) return goTo(c, landing, false);

      // Deleting the old session is what makes the ticket single-use: a
      // replay, or a second tab racing this one, finds nothing to delete.
      const removed = await db
        .delete(sessionTable)
        .where(
          and(
            eq(sessionTable.id, ticket.sid),
            eq(sessionTable.userId, ticket.uid),
          ),
        )
        .returning({ id: sessionTable.id });
      if (removed.length === 0) return goTo(c, landing, false);
      clearSessionCache();

      const token = generateSessionToken();
      const session = await createSession(db, token, ticket.uid);
      setSessionCookie(c, token, new Date(session.expiresAt));
      return goTo(c, landing, false);
    } catch (err) {
      captureRequestException(c, err, { properties: { phase: "claim" } });
      return goTo(c, landing, false);
    }
  });
