import {
  createAuthorizationURL,
  decodeIdTokenClaims,
  exchangeAuthorizationCode,
  generateCodeVerifier,
  generateState,
} from "@umamin/auth/google";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { GoogleAuthErrorCode } from "../../lib/google-auth-errors";
import type { AppBindings } from "../../server-lib/context";
import {
  GOOGLE_OAUTH_CODE_VERIFIER_COOKIE_NAME,
  GOOGLE_OAUTH_INTENT_COOKIE_NAME,
  GOOGLE_OAUTH_STATE_COOKIE_NAME,
} from "../../server-lib/cookies";
import { getDb } from "../../server-lib/db";
import { formatErrorChain } from "../../server-lib/errors";
import {
  googleClaimsSchema,
  signInWithIdentity,
} from "../../server-lib/identity";
import { extractClientIp, rateLimitKeyForIp } from "../../server-lib/ip";
import { isIpDenied } from "../../server-lib/ip-denylist";
import { googleOAuthConfig } from "../../server-lib/oauth";
import { captureRequestException } from "../../server-lib/posthog";
import { checkRateLimit } from "../../server-lib/ratelimit";
import { hasSessionCredential, resolveSession } from "../../server-lib/session";
import { setSessionCookie } from "../../server-lib/session-cookie";

// Google OAuth initiator + callback ported as Hono GET routes at the SAME PATHS
// as apps/www (/auth/google, /auth/google/callback — redirects, not /api). The
// OAuth client in @umamin/auth/google is fetch-based (Workers-safe). State/PKCE
// cookies and the denylist + rate-limit checks live here; the account lookup,
// link, register and session mint are signInWithIdentity in
// server-lib/identity.ts, shared with the native app's routes. revalidateTag is
// dropped. The orchestrator mounts this at /auth/google.

const OAUTH_COOKIE_MAX_AGE = 60 * 10;

function setOauthCookie(
  c: Parameters<typeof getCookie>[0],
  name: string,
  value: string,
  maxAge: number,
) {
  setCookie(c, name, value, {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    maxAge,
    sameSite: "Lax",
  });
}

export const googleAuthApp = new Hono<AppBindings>()
  .get("/", async (c) => {
    // Only "register" may create a new account in the callback, and only
    // "link" may attach a Google identity to the signed-in profile.
    const requested = c.req.query("intent");
    const intent =
      requested === "register" || requested === "link" ? requested : "login";

    if (intent === "link" && !hasSessionCredential(c)) {
      return c.redirect("/login", 302);
    }

    const state = generateState();
    const codeVerifier = generateCodeVerifier();
    const url = await createAuthorizationURL(
      googleOAuthConfig(c.env, c.req.url),
      {
        state,
        codeVerifier,
        scopes: ["openid", "profile", "email"],
      },
    );

    setOauthCookie(
      c,
      GOOGLE_OAUTH_INTENT_COOKIE_NAME,
      intent,
      OAUTH_COOKIE_MAX_AGE,
    );
    setOauthCookie(
      c,
      GOOGLE_OAUTH_STATE_COOKIE_NAME,
      state,
      OAUTH_COOKIE_MAX_AGE,
    );
    setOauthCookie(
      c,
      GOOGLE_OAUTH_CODE_VERIFIER_COOKIE_NAME,
      codeVerifier,
      OAUTH_COOKIE_MAX_AGE,
    );

    return c.redirect(url.toString(), 302);
  })
  .get("/callback", async (c) => {
    const code = c.req.query("code") ?? null;
    const state = c.req.query("state") ?? null;

    const storedState = getCookie(c, GOOGLE_OAUTH_STATE_COOKIE_NAME) ?? null;
    const codeVerifier =
      getCookie(c, GOOGLE_OAUTH_CODE_VERIFIER_COOKIE_NAME) ?? null;
    const intent = getCookie(c, GOOGLE_OAUTH_INTENT_COOKIE_NAME) ?? null;

    const clearOauthCookies = () => {
      setOauthCookie(c, GOOGLE_OAUTH_STATE_COOKIE_NAME, "", 0);
      setOauthCookie(c, GOOGLE_OAUTH_CODE_VERIFIER_COOKIE_NAME, "", 0);
      setOauthCookie(c, GOOGLE_OAUTH_INTENT_COOKIE_NAME, "", 0);
    };
    clearOauthCookies();

    // A signed-in visitor is bounced off /login, so they see errors on
    // /settings. Before the session is resolved, cookie presence decides: no
    // database read on an early failure path. Once it is resolved, pass the
    // answer, because a revoked cookie would send the error to /settings,
    // which bounces to /login and drops it.
    const fail = (
      code: GoogleAuthErrorCode,
      signedIn = hasSessionCredential(c),
    ) => c.redirect(`${signedIn ? "/settings" : "/login"}?error=${code}`, 302);

    if (c.req.query("error") !== undefined) return fail("cancelled");

    if (
      code === null ||
      state === null ||
      storedState === null ||
      codeVerifier === null
    ) {
      return fail("expired");
    }

    if (state !== storedState) {
      return fail("expired");
    }

    const ip = extractClientIp((n) => c.req.header(n));
    if (await isIpDenied(c.env.KV, ip)) {
      return fail("blocked");
    }
    if (
      !(await checkRateLimit(
        c.env,
        "auth",
        `oauth:google:${rateLimitKeyForIp(ip)}`,
      ))
    ) {
      return fail("rate_limited");
    }

    const db = getDb(c.env);

    // A rejected or replayed code is a user/provider outcome, not a bug.
    let idToken: string;
    try {
      ({ idToken } = await exchangeAuthorizationCode(
        googleOAuthConfig(c.env, c.req.url),
        code,
        codeVerifier,
      ));
    } catch {
      return fail("failed");
    }

    try {
      const claims = googleClaimsSchema.safeParse(decodeIdTokenClaims(idToken));
      if (!claims.success) {
        console.log("Invalid ID token claims");
        return fail("failed");
      }

      const googleUser = claims.data;
      const { user } = await resolveSession(c, db);

      const outcome = await signInWithIdentity(
        db,
        {
          providerId: "google",
          sub: googleUser.sub,
          email: googleUser.email,
          picture: googleUser.picture ?? "",
        },
        intent === "link" || intent === "register" ? intent : "login",
        user,
      );

      switch (outcome.status) {
        case "linked":
          return c.redirect("/settings?tab=account", 302);
        case "already_signed_in":
          return c.redirect("/inbox", 302);
        case "signed_in":
          setSessionCookie(c, outcome.token, new Date(outcome.expiresAt));
          return c.redirect("/inbox", 302);
      }

      switch (outcome.code) {
        // The session ended between Settings and Google.
        case "session_expired":
          return fail("expired", false);
        case "already_linked":
          return fail("already_linked");
        case "has_provider":
          return fail("has_google");
        case "suspended":
          return c.redirect("/banned", 302);
        case "no_account":
          return c.redirect("/login?error=no_account", 302);
      }
    } catch (err) {
      console.error("oauth_callback_failed", formatErrorChain(err));
      captureRequestException(c, err, {
        properties: { oauth: "google", intent },
      });
      return fail("failed");
    }
  });

export type GoogleAuthType = typeof googleAuthApp;
