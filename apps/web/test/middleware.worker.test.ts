import { env } from "cloudflare:test";
import type { MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../src/server-lib/env";
import { ACCESS_BLOCKED_ERROR } from "../src/server-lib/errors";
import { __clearDenylistCache, denyIp } from "../src/server-lib/ip-denylist";
import {
  cookieRenewal,
  csrfOriginCheck,
  ipDenylist,
  securityHeadersMiddleware,
} from "../src/server-lib/middleware";
import type { SessionValidationResult } from "../src/server-lib/session";

const kv = (env as { KV: KVNamespace }).KV;
const OK = "ok";

type App = Hono<{ Bindings: AppEnv }>;

function appWith(mw: MiddlewareHandler): App {
  return new Hono<{ Bindings: AppEnv }>()
    .use("*", mw)
    .all("*", (c) => c.text(OK));
}

async function fetch(app: App, path: string, init?: RequestInit) {
  return app.fetch(
    new Request(`https://x.test${path}`, init),
    env as unknown as AppEnv,
  );
}

describe("middleware", () => {
  describe("ipDenylist", () => {
    beforeEach(async () => {
      __clearDenylistCache();
      // Entries live one-per-key now; the legacy array key is still read.
      await kv.delete("ip:denylist");
      const { keys } = await kv.list({ prefix: "ip:denylist:" });
      await Promise.all(keys.map((key) => kv.delete(key.name)));
    });

    it("403s a denied IP (via CF-Connecting-IP)", async () => {
      await denyIp(kv, "198.51.100.7");
      __clearDenylistCache();
      const res = await fetch(appWith(ipDenylist()), "/feed", {
        headers: { "cf-connecting-ip": "198.51.100.7" },
      });
      expect(res.status).toBe(403);
    });

    // Two blocks in a row used to be a get→mutate→put on one JSON array, so the
    // second write could clobber the first and silently unblock it.
    it("keeps every entry when IPs are denied back to back", async () => {
      await denyIp(kv, "198.51.100.1");
      await denyIp(kv, "198.51.100.2");
      await denyIp(kv, "198.51.100.3");
      __clearDenylistCache();

      for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.3"]) {
        const res = await fetch(appWith(ipDenylist()), "/feed", {
          headers: { "cf-connecting-ip": ip },
        });
        expect(res.status, `${ip} should still be denied`).toBe(403);
      }
    });

    it("answers /api in the JSON envelope so the block message survives", async () => {
      await denyIp(kv, "198.51.100.9");
      __clearDenylistCache();
      const res = await fetch(appWith(ipDenylist()), "/api/me", {
        headers: { "cf-connecting-ip": "198.51.100.9" },
      });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: ACCESS_BLOCKED_ERROR });
    });

    it("passes a non-denied IP", async () => {
      const res = await fetch(appWith(ipDenylist()), "/feed", {
        headers: { "cf-connecting-ip": "198.51.100.8" },
      });
      expect(await res.text()).toBe(OK);
    });

    it("skips static asset paths", async () => {
      await denyIp(kv, "198.51.100.7");
      __clearDenylistCache();
      const res = await fetch(appWith(ipDenylist()), "/icon.png", {
        headers: { "cf-connecting-ip": "198.51.100.7" },
      });
      expect(res.status).toBe(200);
    });
  });

  describe("csrfOriginCheck", () => {
    const app = appWith(csrfOriginCheck());

    it("403s a cookie-authed cross-origin mutation", async () => {
      const res = await fetch(app, "/x", {
        method: "POST",
        headers: {
          cookie: "session=tok",
          origin: "https://evil.test",
          host: "x.test",
        },
      });
      expect(res.status).toBe(403);
    });

    it("allows a same-origin cookie mutation", async () => {
      const res = await fetch(app, "/x", {
        method: "POST",
        headers: {
          cookie: "session=tok",
          origin: "https://x.test",
          host: "x.test",
        },
      });
      expect(await res.text()).toBe(OK);
    });

    it("allows a bearer mutation with no Origin (mobile)", async () => {
      const res = await fetch(app, "/x", {
        method: "POST",
        headers: {
          cookie: "session=tok",
          authorization: "Bearer t",
          host: "x.test",
        },
      });
      expect(await res.text()).toBe(OK);
    });

    it("ignores GET requests", async () => {
      expect((await fetch(app, "/x")).status).toBe(200);
    });

    // Mirrors apps/www proxy.ts: EVERY non-GET must pass Origin-vs-Host, even
    // anonymous ones — so a future anonymous page POST can't slip in unguarded.
    it("rejects an anonymous cross-origin mutation", async () => {
      const anon = await fetch(app, "/x", {
        method: "POST",
        headers: { origin: "https://evil.test", host: "x.test" },
      });
      expect(anon.status).toBe(403);
    });

    it("allows an anonymous same-origin mutation", async () => {
      const anon = await fetch(app, "/x", {
        method: "POST",
        headers: { origin: "https://x.test", host: "x.test" },
      });
      expect(await anon.text()).toBe(OK);
    });

    // Payment webhooks (api/webhooks.ts) are server-to-server POSTs that never
    // carry an Origin; they authenticate by HMAC signature instead. Without
    // this exemption every Lemon Squeezy delivery would 403 at the front door.
    it("exempts /api/webhooks/* so signature-authed POSTs get through", async () => {
      const res = await fetch(app, "/api/webhooks/lemonsqueezy", {
        method: "POST",
        headers: { host: "x.test" },
      });
      expect(await res.text()).toBe(OK);
    });

    // The native app signs in before it has a bearer token, and sends no
    // Origin. Those routes never read the cookie session or set a cookie.
    it("exempts the native app's sign-in routes", async () => {
      for (const route of ["login", "signup", "google", "apple"]) {
        const res = await fetch(app, `/api/auth/native/${route}`, {
          method: "POST",
          headers: { host: "x.test" },
        });
        expect(await res.text(), route).toBe(OK);
      }
    });

    it("keeps guarding the website's own sign-in and its neighbours", async () => {
      for (const path of [
        "/api/actions/login",
        "/api/auth/nativex/login",
        "/auth/google/callback",
      ]) {
        const res = await fetch(app, path, {
          method: "POST",
          headers: {
            cookie: "session=tok",
            origin: "https://evil.test",
            host: "x.test",
          },
        });
        expect(res.status, path).toBe(403);
      }
    });
  });

  describe("securityHeadersMiddleware", () => {
    it("attaches the ported CSP + security headers", async () => {
      const res = await fetch(appWith(securityHeadersMiddleware()), "/feed");
      const csp = res.headers.get("content-security-policy-report-only") ?? "";
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("https://w.soundcloud.com");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("referrer-policy")).toBe(
        "strict-origin-when-cross-origin",
      );
    });

    it("enforces framing protection independently of the report-only policy", async () => {
      const res = await fetch(appWith(securityHeadersMiddleware()), "/feed");
      expect(res.headers.get("content-security-policy")).toBe(
        "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
      );
      expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
      expect(res.headers.get("content-security-policy-report-only")).toContain(
        "script-src",
      );
    });

    // posthog-js posts exceptions to api_host and pulls its remote config +
    // extension bundles from the assets host. Missing either directive drops
    // browser-side error tracking silently once the CSP stops being
    // Report-Only. See lib/posthog.ts.
    it("allows the PostHog ingest and assets hosts", async () => {
      const res = await fetch(appWith(securityHeadersMiddleware()), "/feed");
      const csp = res.headers.get("content-security-policy-report-only") ?? "";
      const connectSrc = csp
        .split("; ")
        .find((d) => d.startsWith("connect-src"));
      const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src"));
      expect(connectSrc).toContain("https://us.i.posthog.com");
      expect(connectSrc).toContain("https://us-assets.i.posthog.com");
      expect(scriptSrc).toContain("https://us-assets.i.posthog.com");
    });

    // Only the production environment sets SEO_INDEXABLE=true; every other
    // deployment (staging on dev.umamin.link, local) must opt out of indexing.
    it("noindexes any environment that isn't flagged indexable", async () => {
      const res = await fetch(appWith(securityHeadersMiddleware()), "/feed");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    });

    // Next served every dynamic page as `private, no-store, max-age=0`; a
    // Worker sends no Cache-Control at all, which leaves authenticated HTML
    // (and any appended Set-Cookie) heuristically cacheable.
    it("pins SSR HTML to no-store", async () => {
      const html = new Hono<{ Bindings: AppEnv }>()
        .use("*", securityHeadersMiddleware())
        .get("*", (c) => c.html("<p>hi</p>"));
      const res = await fetch(html, "/feed");
      expect(res.headers.get("cache-control")).toBe(
        "private, no-store, max-age=0",
      );
    });

    it("leaves an API route's own cache envelope alone", async () => {
      const api = new Hono<{ Bindings: AppEnv }>()
        .use("*", securityHeadersMiddleware())
        .get("*", (c) => {
          c.header("Cache-Control", "public, max-age=0, s-maxage=180");
          return c.json({ ok: true });
        });
      const res = await fetch(api, "/api/public/notes");
      expect(res.headers.get("cache-control")).toBe(
        "public, max-age=0, s-maxage=180",
      );
    });

    it("omits X-Robots-Tag when SEO_INDEXABLE is true", async () => {
      const app = appWith(securityHeadersMiddleware());
      const res = await app.fetch(new Request("https://x.test/feed"), {
        ...(env as object),
        SEO_INDEXABLE: "true",
      } as unknown as AppEnv);
      expect(res.headers.get("x-robots-tag")).toBeNull();
    });
  });

  describe("cookieRenewal", () => {
    const LIVE = {
      session: { id: "s", userId: "u", expiresAt: Date.now() + 1e9 },
      user: {},
    } as unknown as SessionValidationResult;
    const NONE: SessionValidationResult = { session: null, user: null };
    const app = appWith(cookieRenewal(async () => LIVE));

    it("re-slides the session cookie on a GET page route when no marker exists", async () => {
      const res = await fetch(app, "/feed", {
        headers: { cookie: "session=tok" },
      });
      const setCookie = res.headers.get("set-cookie") ?? "";
      expect(setCookie).toContain("session=tok");
      expect(setCookie).toContain("session_r=");
    });

    it("skips /api/* routes", async () => {
      const res = await fetch(app, "/api/whatever", {
        headers: { cookie: "session=tok" },
      });
      expect(res.headers.get("set-cookie")).toBeNull();
    });

    it("does not renew again within the interval (recent marker)", async () => {
      const res = await fetch(app, "/feed", {
        headers: { cookie: `session=tok; session_r=${Date.now()}` },
      });
      expect(res.headers.get("set-cookie")).toBeNull();
    });

    it("does nothing without a session cookie", async () => {
      const res = await fetch(app, "/feed");
      expect(res.headers.get("set-cookie")).toBeNull();
    });

    // A revoked or expired session used to get its cookie re-slid for another
    // 30 days on every due page load, so it never went away.
    it("clears a cookie whose session no longer exists", async () => {
      const res = await fetch(
        appWith(cookieRenewal(async () => NONE)),
        "/feed",
        {
          headers: { cookie: "session=dead" },
        },
      );
      const cookies = res.headers.getSetCookie();
      expect(cookies.some((v) => v.startsWith("session=dead"))).toBe(false);
      expect(
        cookies.some((v) => v.startsWith("session=;") && /Max-Age=0/i.test(v)),
      ).toBe(true);
    });

    it("keeps renewing when the session lookup fails", async () => {
      const failing = cookieRenewal(async () => {
        throw new Error("turso unreachable");
      });
      const res = await fetch(appWith(failing), "/feed", {
        headers: { cookie: "session=tok" },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("set-cookie") ?? "").toContain("session=tok");
    });

    it("looks the session up only when a renewal is due", async () => {
      const validate = vi.fn(async () => NONE);
      const res = await fetch(appWith(cookieRenewal(validate)), "/feed", {
        headers: { cookie: `session=tok; session_r=${Date.now()}` },
      });
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(validate).not.toHaveBeenCalled();
    });

    // A banned account's sessions are gone, and the callback sends it to
    // /banned without minting one. Clearing the cookie must not touch that.
    it("keeps the banned redirect while clearing the dead cookie", async () => {
      const callback = new Hono<{ Bindings: AppEnv }>()
        .use(
          "*",
          cookieRenewal(async () => NONE),
        )
        .get("/auth/google/callback", (c) => c.redirect("/banned", 302));

      const res = await fetch(callback, "/auth/google/callback", {
        headers: { cookie: "session=dead" },
      });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/banned");
      expect(
        res.headers.getSetCookie().some((v) => v.startsWith("session=dead")),
      ).toBe(false);
    });

    // The Google OAuth callback is a GET that mints a session. Appending a
    // renewal for the request's OLD token would win (last Set-Cookie for a name
    // wins) and silently undo the fresh login.
    it("skips renewal when the route already minted a session cookie", async () => {
      const minting = new Hono<{ Bindings: AppEnv }>()
        .use(
          "*",
          cookieRenewal(async () => NONE),
        )
        .get("/auth/google/callback", (c) => {
          c.header("set-cookie", "session=fresh; Path=/; HttpOnly", {
            append: true,
          });
          return c.redirect("/inbox", 302);
        });

      const res = await fetch(minting, "/auth/google/callback", {
        headers: { cookie: "session=stale" },
      });

      const cookies = res.headers.getSetCookie();
      expect(cookies).toHaveLength(1);
      expect(cookies[0]).toContain("session=fresh");
    });
  });
});
