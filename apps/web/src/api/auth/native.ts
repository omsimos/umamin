import { AppleAuthError, exchangeAuthorizationCode } from "@umamin/auth/apple";
import {
  type IdTokenClaims,
  IdTokenError,
  verifyIdToken,
} from "@umamin/auth/jwt";
import {
  type NativeAuthError,
  type NativeAuthErrorCode,
  type NativeAuthIntent,
  type NativeAuthSuccess,
  nativeAppleSchema,
  nativeGoogleSchema,
} from "@umamin/contracts/native-auth";
import { aesEncrypt } from "@umamin/encryption";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  APPLE_ISSUER,
  APPLE_JWKS_URL,
  appleClientConfig,
  revokeAppleTokens,
} from "../../server-lib/apple";
import type { AppBindings } from "../../server-lib/context";
import { getCurrentUserData } from "../../server-lib/data";
import type { Db } from "../../server-lib/db";
import {
  ACCESS_BLOCKED_ERROR,
  accountSuspendedMessage,
  formatErrorChain,
  INVALID_INPUT_ERROR,
  NATIVE_AUTH_ALREADY_LINKED_ERROR,
  NATIVE_AUTH_FAILED_ERROR,
  NATIVE_AUTH_HAS_PROVIDER_ERROR,
  NATIVE_AUTH_INVALID_TOKEN_ERROR,
  NATIVE_AUTH_NO_ACCOUNT_ERROR,
  NATIVE_AUTH_NOT_CONFIGURED_ERROR,
  NATIVE_AUTH_SESSION_ERROR,
} from "../../server-lib/errors";
import {
  googleClaimsSchema,
  type Identity,
  type IdentityProviderId,
  signInWithIdentity,
} from "../../server-lib/identity";
import { extractClientIp, rateLimitKeyForIp } from "../../server-lib/ip";
import { isIpDenied } from "../../server-lib/ip-denylist";
import {
  loginWithPassword,
  signupWithPassword,
} from "../../server-lib/password-auth";
import { captureRequestException } from "../../server-lib/posthog";
import { checkRateLimit, RATE_LIMIT_ERROR } from "../../server-lib/ratelimit";
import {
  readBearerToken,
  validateSessionToken,
} from "../../server-lib/session";
import { ctxDb, defer } from "../actions/_shared";

// Sign-in for the native app, mounted at /api/auth/native. Each route answers
// `{ token, expiresAt, user }` (user is what GET /api/me returns) or
// `{ error, code }`, and never sets a cookie: the app sends the token back as
// `Authorization: Bearer`. Shapes live in @umamin/contracts/native-auth.
//
// These routes skip the CSRF Origin check (server-lib/csrf.ts
// isCsrfExemptPath), because a native client sends no Origin. That is safe
// only while nothing here acts on the cookie session: the one route that needs
// a viewer (a "link" intent) reads it from the bearer token alone.

type AppContext = Context<AppBindings>;

const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

const STATUS: Record<NativeAuthErrorCode, ContentfulStatusCode> = {
  invalid_input: 400,
  invalid_credentials: 401,
  invalid_token: 401,
  unauthorized: 401,
  suspended: 403,
  blocked: 403,
  no_account: 404,
  username_taken: 409,
  already_linked: 409,
  has_provider: 409,
  rate_limited: 429,
  failed: 500,
  not_configured: 503,
};

function fail(c: AppContext, code: NativeAuthErrorCode, error: string) {
  c.header("Cache-Control", "no-store");
  return c.json({ error, code } satisfies NativeAuthError, STATUS[code]);
}

function unexpected(
  c: AppContext,
  err: unknown,
  properties: Record<string, unknown>,
) {
  console.error("native_auth_failed", formatErrorChain(err));
  captureRequestException(c, err, {
    properties: { client: "native", ...properties },
  });
  return fail(c, "failed", NATIVE_AUTH_FAILED_ERROR);
}

function notConfigured(c: AppContext, provider: IdentityProviderId) {
  captureRequestException(
    c,
    new Error(`Native ${provider} sign-in is not configured`),
    { properties: { client: "native", oauth: provider } },
  );
  return fail(c, "not_configured", NATIVE_AUTH_NOT_CONFIGURED_ERROR);
}

// The session as the app receives it, with the same user object /api/me
// returns, so the app needs no second request after signing in.
async function issue(
  c: AppContext,
  db: Db,
  session: { userId: string; token: string; expiresAt: number },
) {
  const { user } = await getCurrentUserData(
    db,
    session.userId,
    c.env.MODERATOR_USERS,
  );
  if (!user) throw new Error("Signed-in user has no row");
  c.header("Cache-Control", "no-store");
  return c.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user,
  } satisfies NativeAuthSuccess);
}

// The same denylist check and the same per-IP budget as the website's Google
// callback (`oauth:google:<ip>`), so the two clients can't double a budget.
async function gate(
  c: AppContext,
  provider: IdentityProviderId,
): Promise<Response | null> {
  const ip = extractClientIp((n) => c.req.header(n));
  if (await isIpDenied(c.env.KV, ip)) {
    return fail(c, "blocked", ACCESS_BLOCKED_ERROR);
  }
  if (
    !(await checkRateLimit(
      c.env,
      "auth",
      `oauth:${provider}:${rateLimitKeyForIp(ip)}`,
    ))
  ) {
    return fail(c, "rate_limited", RATE_LIMIT_ERROR);
  }
  return null;
}

// A rejected token is the client's problem. An unreachable key set is ours,
// so it is reported.
function rejectedToken(
  c: AppContext,
  err: unknown,
  provider: IdentityProviderId,
) {
  if (err instanceof IdTokenError && err.code !== "jwks_unavailable") {
    return fail(c, "invalid_token", NATIVE_AUTH_INVALID_TOKEN_ERROR);
  }
  return unexpected(c, err, { oauth: provider, phase: "verify" });
}

async function finishIdentity(
  c: AppContext,
  db: Db,
  identity: Identity,
  intent: NativeAuthIntent,
  // Runs when the identity ends up linked to no account: a login with no
  // account, or a link refused because the profile already has this
  // provider. Not on already_linked, where another account owns the identity.
  onUnclaimed?: () => void,
): Promise<Response> {
  // Only a link acts on an existing session, and only on one named by a bearer
  // token. A login or register always mints a new session.
  let viewer: { id: string; token: string; expiresAt: number } | null = null;
  if (intent === "link") {
    const token = readBearerToken(c);
    const current = token ? await validateSessionToken(db, token) : null;
    if (token && current?.session && current.user) {
      viewer = {
        id: current.user.id,
        token,
        expiresAt: current.session.expiresAt,
      };
    }
  }

  const outcome = await signInWithIdentity(
    db,
    identity,
    intent,
    viewer ? { id: viewer.id } : null,
  );

  switch (outcome.status) {
    case "signed_in":
      return issue(c, db, outcome);
    case "linked":
      // The app keeps the token it already has.
      if (!viewer) throw new Error("Linked without a viewer");
      return issue(c, db, { userId: viewer.id, ...viewer });
    case "already_signed_in":
      throw new Error("A native sign-in never passes a viewer");
  }

  switch (outcome.code) {
    case "session_expired":
      return fail(c, "unauthorized", NATIVE_AUTH_SESSION_ERROR);
    case "no_account":
      onUnclaimed?.();
      return fail(c, "no_account", NATIVE_AUTH_NO_ACCOUNT_ERROR);
    case "already_linked":
      return fail(c, "already_linked", NATIVE_AUTH_ALREADY_LINKED_ERROR);
    case "has_provider":
      onUnclaimed?.();
      return fail(c, "has_provider", NATIVE_AUTH_HAS_PROVIDER_ERROR);
    case "suspended":
      return fail(c, "suspended", accountSuspendedMessage(outcome.banReason));
  }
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

const readJson = (c: AppContext) => c.req.json().catch(() => undefined);

export const nativeAuthApp = new Hono<AppBindings>()
  // These routes skip the Origin check (server-lib/csrf.ts). Requiring a JSON
  // body keeps that from letting another website post to them from a
  // visitor's browser: a cross-site page can only send application/json after
  // a CORS preflight, which this API never grants. Without it, such a page
  // could spend the visitor's sign-in rate limit or sign up from their IP.
  .use(async (c, next) => {
    const type = c.req.header("content-type") ?? "";
    if (!/^application\/json\b/i.test(type)) {
      return fail(c, "invalid_input", INVALID_INPUT_ERROR);
    }
    await next();
  })
  .post("/login", async (c) => {
    const db = ctxDb(c);
    const result = await loginWithPassword(c, db, "native");
    if (!result.ok) return fail(c, result.code, result.error);
    try {
      return await issue(c, db, result);
    } catch (err) {
      return unexpected(c, err, { action: "login" });
    }
  })
  .post("/signup", async (c) => {
    const db = ctxDb(c);
    const result = await signupWithPassword(c, db, "native");
    if (!result.ok) return fail(c, result.code, result.error);
    try {
      return await issue(c, db, result);
    } catch (err) {
      return unexpected(c, err, { action: "signup" });
    }
  })
  .post("/google", async (c) => {
    const audiences = (c.env.GOOGLE_NATIVE_CLIENT_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    if (audiences.length === 0) return notConfigured(c, "google");

    const input = nativeGoogleSchema.safeParse(await readJson(c));
    if (!input.success) return fail(c, "invalid_input", INVALID_INPUT_ERROR);
    const { idToken, intent } = input.data;

    const refused = await gate(c, "google");
    if (refused) return refused;

    const db = ctxDb(c);
    try {
      let claims: IdTokenClaims;
      try {
        claims = await verifyIdToken(idToken, {
          jwksUrl: GOOGLE_JWKS_URL,
          issuers: GOOGLE_ISSUERS,
          audiences,
        });
      } catch (err) {
        return rejectedToken(c, err, "google");
      }

      // The website's flow only ever sees verified addresses; hold the app
      // to the same bar.
      const verified =
        claims.email_verified === true || claims.email_verified === "true";
      const parsed = googleClaimsSchema.safeParse(claims);
      if (!verified || !parsed.success) {
        return fail(c, "invalid_token", NATIVE_AUTH_INVALID_TOKEN_ERROR);
      }

      return await finishIdentity(
        c,
        db,
        {
          providerId: "google",
          sub: parsed.data.sub,
          email: parsed.data.email,
          picture: parsed.data.picture ?? "",
        },
        intent,
      );
    } catch (err) {
      return unexpected(c, err, { oauth: "google", intent });
    }
  })
  .post("/apple", async (c) => {
    const apple = appleClientConfig(c.env);
    if (!apple) return notConfigured(c, "apple");

    const input = nativeAppleSchema.safeParse(await readJson(c));
    if (!input.success) return fail(c, "invalid_input", INVALID_INPUT_ERROR);
    const { identityToken, authorizationCode, nonce, intent } = input.data;

    const refused = await gate(c, "apple");
    if (refused) return refused;

    const db = ctxDb(c);
    try {
      let claims: IdTokenClaims;
      try {
        claims = await verifyIdToken(identityToken, {
          jwksUrl: APPLE_JWKS_URL,
          issuers: [APPLE_ISSUER],
          audiences: [apple.clientId],
          // expo-apple-authentication hands Apple the nonce as given, so the
          // app passes SHA-256 hex of a random value to signInAsync and sends
          // the raw value here. Apple's token carries the hash; a replayed
          // token would need the raw value too.
          nonce: await sha256Hex(nonce),
        });
      } catch (err) {
        return rejectedToken(c, err, "apple");
      }

      // The refresh token is what account deletion revokes, so a new account
      // or a new link must have one. A sign-in can go ahead without it: the
      // row keeps the token it was stored with.
      let refreshToken: string | undefined;
      try {
        ({ refreshToken } = await exchangeAuthorizationCode(
          apple,
          authorizationCode,
        ));
      } catch (err) {
        const rejected =
          err instanceof AppleAuthError && err.code === "invalid_grant";
        if (intent !== "login") {
          return rejected
            ? fail(c, "invalid_token", NATIVE_AUTH_INVALID_TOKEN_ERROR)
            : unexpected(c, err, { oauth: "apple", phase: "exchange" });
        }
        if (!rejected) {
          captureRequestException(c, err, {
            properties: { client: "native", oauth: "apple", phase: "exchange" },
          });
        }
      }

      return await finishIdentity(
        c,
        db,
        {
          providerId: "apple",
          sub: claims.sub,
          // Apple may send a private relay address, or none at all after the
          // first sign-in. Either is fine: it is only shown on the
          // linked-account card.
          email: typeof claims.email === "string" ? claims.email : "",
          picture: "",
          ...(refreshToken !== undefined && {
            refreshToken: await aesEncrypt(refreshToken),
          }),
        },
        intent,
        // No row will hold this token, so nothing could revoke it at account
        // deletion, and Umamin would stay in the person's Apple ID list of
        // connected apps. No account is linked to this Apple ID, so revoking
        // it can't sign anyone out.
        refreshToken === undefined
          ? undefined
          : () =>
              defer(c)(
                revokeAppleTokens(apple, [refreshToken]).catch((err) =>
                  captureRequestException(c, err, {
                    properties: {
                      client: "native",
                      oauth: "apple",
                      phase: "revoke-unclaimed",
                    },
                  }),
                ),
              ),
      );
    } catch (err) {
      return unexpected(c, err, { oauth: "apple", intent });
    }
  });
