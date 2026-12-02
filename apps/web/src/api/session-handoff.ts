import { sessionTable, userTable } from "@umamin/db/schema/user";
import { aesDecrypt, aesEncrypt } from "@umamin/encryption";
import { and, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppBindings } from "../server-lib/context";
import { captureRequestException } from "../server-lib/posthog";
import {
  clearSessionCache,
  createSession,
  generateSessionToken,
  hasSessionCredential,
  resolveSession,
} from "../server-lib/session";
import { setSessionCookie } from "../server-lib/session-cookie";
import { ctxDb } from "./actions/_shared";

// Moving the website from www.umamin.link to www.umamin.app. Session cookies
// are host-only, so without this every signed-in person would arrive signed
// out, and the site has no password reset.
//
// The umamin.link zone redirects page visits on www.umamin.link to
// /api/session/handoff/<path> on the same host. /api/* is exempt from that
// redirect, so these routes still run there and still get the cookie. A
// signed-in browser then takes four hops:
//
// 1. handoff (old host): has a session cookie, so go to begin.
// 2. begin (new host): set a random nonce in a host-only cookie on
//    www.umamin.app, and go to mint with the nonce.
// 3. mint (old host): read the session and seal a ticket naming it and the
//    nonce's hash, then go to claim.
// 4. claim (new host): open the ticket, check the nonce cookie matches,
//    delete the old session and set a new one.
//
// Anyone without a session goes straight to the same page on www.umamin.app.
//
// The ticket is AES-GCM sealed and never holds the session token. It lasts a
// minute, and claiming it deletes the old session, so it works once. The
// nonce ties it to the browser that started the trip: a ticket someone sends
// to another person, to sign them into the sender's account, finds no
// matching cookie in that person's browser, and they just land signed out.

export const OLD_HOST = "www.umamin.link";
export const NEW_HOST = "www.umamin.app";
const OLD_ORIGIN = `https://${OLD_HOST}`;
const NEW_ORIGIN = `https://${NEW_HOST}`;
const TICKET_TTL_MS = 60_000;
const NONCE_TTL_S = 300;
const NONCE = /^[0-9a-f]{64}$/;

const secure = process.env.NODE_ENV === "production";
const NONCE_COOKIE = secure ? "__Host-handoff-nonce" : "handoff-nonce";

type Ticket = { v: 2; sid: string; uid: string; exp: number; nh: string };

/** A same-site path to land on, or "/" for anything that could leave it. */
export function safeNext(raw: string): string {
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/";
  }
  // Never land on the handoff itself, which would loop.
  if (raw.startsWith("/api/session/")) return "/";
  return raw;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

function newNonce(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// Only a top-level page load moves a session. Images, scripts and fetches a
// stale page still makes to the old host must not each start a trip.
function isPageVisit(c: Context): boolean {
  const mode = c.req.header("sec-fetch-mode");
  if (mode) return mode === "navigate";
  return (c.req.header("accept") ?? "").includes("text/html");
}

function goTo(c: Context, url: string, permanent = false) {
  c.header("Cache-Control", "no-store");
  return c.redirect(url, permanent ? 301 : 302);
}

function withNext(base: string, next: string, extra: Record<string, string>) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(extra)) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set("next", next);
  return url.toString();
}

export const sessionHandoffApp = new Hono<AppBindings>()
  .get("/session/handoff/*", (c) => {
    const url = new URL(c.req.url);
    const rest = url.pathname.slice("/api/session/handoff".length) || "/";
    const next = safeNext(`${rest}${url.search}`);
    if (url.host !== OLD_HOST || !isPageVisit(c) || !hasSessionCredential(c)) {
      return goTo(c, `${NEW_ORIGIN}${next}`, true);
    }
    return goTo(c, withNext(`${NEW_ORIGIN}/api/session/begin`, next, {}));
  })
  .get("/session/begin", (c) => {
    const url = new URL(c.req.url);
    const next = safeNext(url.searchParams.get("next") ?? "/");
    if (url.host !== NEW_HOST || !isPageVisit(c)) {
      return goTo(c, `${NEW_ORIGIN}${next}`);
    }
    const nonce = newNonce();
    setCookie(c, NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: NONCE_TTL_S,
    });
    return goTo(
      c,
      withNext(`${OLD_ORIGIN}/api/session/mint`, next, { n: nonce }),
    );
  })
  .get("/session/mint", async (c) => {
    const url = new URL(c.req.url);
    const next = safeNext(url.searchParams.get("next") ?? "/");
    const fallback = `${NEW_ORIGIN}${next}`;
    const nonce = url.searchParams.get("n") ?? "";
    if (url.host !== OLD_HOST || !isPageVisit(c) || !NONCE.test(nonce)) {
      return goTo(c, fallback);
    }
    try {
      const { session, user, source } = await resolveSession(c, ctxDb(c));
      if (!session || !user || source !== "cookie") return goTo(c, fallback);
      const ticket: Ticket = {
        v: 2,
        sid: session.id,
        uid: user.id,
        exp: Date.now() + TICKET_TTL_MS,
        nh: await sha256Hex(nonce),
      };
      const sealed = await aesEncrypt(JSON.stringify(ticket));
      return goTo(
        c,
        withNext(`${NEW_ORIGIN}/api/session/claim`, next, { t: sealed }),
      );
    } catch (err) {
      // A failed handoff must still move the person to the new site.
      captureRequestException(c, err, { properties: { phase: "handoff" } });
      return goTo(c, fallback);
    }
  })
  .get("/session/claim", async (c) => {
    const url = new URL(c.req.url);
    const next = safeNext(url.searchParams.get("next") ?? "/");
    const landing = `${NEW_ORIGIN}${next}`;
    const sealed = url.searchParams.get("t");
    const nonce = getCookie(c, NONCE_COOKIE) ?? "";
    // One trip per nonce, whatever happens next.
    deleteCookie(c, NONCE_COOKIE, { path: "/", secure });
    if (url.host !== NEW_HOST || !sealed || !NONCE.test(nonce)) {
      return goTo(c, landing);
    }

    let ticket: Ticket;
    try {
      ticket = JSON.parse(await aesDecrypt(sealed)) as Ticket;
    } catch {
      return goTo(c, landing);
    }
    if (
      ticket.v !== 2 ||
      typeof ticket.sid !== "string" ||
      typeof ticket.uid !== "string" ||
      !(ticket.exp > Date.now()) ||
      ticket.nh !== (await sha256Hex(nonce))
    ) {
      return goTo(c, landing);
    }

    try {
      const db = ctxDb(c);
      const [owner] = await db
        .select({ bannedAt: userTable.bannedAt })
        .from(userTable)
        .where(eq(userTable.id, ticket.uid))
        .limit(1);
      if (!owner || owner.bannedAt) return goTo(c, landing);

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
      if (removed.length === 0) return goTo(c, landing);
      clearSessionCache();

      const token = generateSessionToken();
      const session = await createSession(db, token, ticket.uid);
      setSessionCookie(c, token, new Date(session.expiresAt));
      return goTo(c, landing);
    } catch (err) {
      captureRequestException(c, err, { properties: { phase: "claim" } });
      return goTo(c, landing);
    }
  });
