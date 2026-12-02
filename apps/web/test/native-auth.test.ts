import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// Same argon2 stand-in as actions-auth.test.ts: the real driver's .wasm only
// loads in the workers pool, and these flows need real libSQL (node pool).
vi.mock("../src/server-lib/argon2", () => ({
  hash: async (pw: string) =>
    `$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$${Buffer.from(pw).toString("base64")}`,
  verify: async (phc: string, pw: string) =>
    phc.endsWith(Buffer.from(pw).toString("base64")),
}));

const { captureRequestException } = vi.hoisted(() => ({
  captureRequestException: vi.fn(),
}));

vi.mock("../src/server-lib/posthog", () => ({
  captureRequestException,
  captureServerException: vi.fn(),
}));

// aesEncrypt/aesDecrypt read the key from process.env. 32 zero bytes.
process.env.AES_256_GCM_KEY = Buffer.from(new Uint8Array(32)).toString(
  "base64",
);

import { __clearJwksCache } from "@umamin/auth/jwt";
import type {
  NativeAuthError,
  NativeAuthSuccess,
} from "@umamin/contracts/native-auth";
import { accountTable, sessionTable, userTable } from "@umamin/db/schema/user";
import { aesDecrypt } from "@umamin/encryption";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { nativeAuthApp } from "../src/api/auth/native";
import type { AppBindings } from "../src/server-lib/context";
import type { Db } from "../src/server-lib/db";
import type { AppEnv } from "../src/server-lib/env";
import { accountSuspendedMessage } from "../src/server-lib/errors";
import { csrfOriginCheck } from "../src/server-lib/middleware";
import { INCORRECT_CREDENTIALS_ERROR } from "../src/server-lib/password-auth";
import { RATE_LIMIT_ERROR } from "../src/server-lib/ratelimit";
import {
  __clearSessionCache,
  createSession,
  generateSessionToken,
  validateSessionToken,
} from "../src/server-lib/session";
import { makeTestDb } from "./helpers/db";

type CryptoKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

const GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const APPLE_KEYS = "https://appleid.apple.com/auth/keys";
const APPLE_TOKEN = "https://appleid.apple.com/auth/token";
const APPLE_REVOKE = "https://appleid.apple.com/auth/revoke";
const GOOGLE_AUD = "android.apps.googleusercontent.com";
const BUNDLE_ID = "link.umamin.app";
const RAW_NONCE = "raw-nonce-0123456789abcdef";
const PASSWORD = "password123";

let signingKey: CryptoKey;
let publicJwk: Record<string, unknown>;
let applePem: string;

const state = {
  appleTokenStatus: 200,
  appleTokenBody: { refresh_token: "apple-refresh-1" } as unknown,
  appleCodes: [] as string[],
  appleRevoked: [] as string[],
};

beforeAll(async () => {
  const rsa = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as { publicKey: CryptoKey; privateKey: CryptoKey };
  signingKey = rsa.privateKey;
  publicJwk = (await crypto.subtle.exportKey("jwk", rsa.publicKey)) as Record<
    string,
    unknown
  >;

  const ec = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign"],
  )) as { privateKey: CryptoKey };
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", ec.privateKey);
  applePem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(pkcs8 as ArrayBuffer).toString("base64")}\n-----END PRIVATE KEY-----`;
});

const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

async function idToken(kid: string, claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "RS256", kid, typ: "JWT" });
  const body = b64({ iat: now - 10, exp: now + 600, ...claims });
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    signingKey,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${Buffer.from(sig).toString("base64url")}`;
}

function googleToken(over: Record<string, unknown> = {}) {
  return idToken("google-1", {
    iss: "https://accounts.google.com",
    aud: GOOGLE_AUD,
    sub: "google-sub-1",
    email: "alice@gmail.com",
    email_verified: true,
    picture: "https://lh3.googleusercontent.com/a/alice",
    ...over,
  });
}

function sha256Hex(value: string) {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(value))
    .then((d) => Buffer.from(d).toString("hex"));
}

async function appleToken(over: Record<string, unknown> = {}) {
  return idToken("apple-1", {
    iss: "https://appleid.apple.com",
    aud: BUNDLE_ID,
    sub: "001234.apple-sub.0001",
    email: "x1y2@privaterelay.appleid.com",
    nonce: await sha256Hex(RAW_NONCE),
    ...over,
  });
}

function stubProviders() {
  const fetchMock = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === GOOGLE_CERTS) {
        return Response.json({ keys: [{ ...publicJwk, kid: "google-1" }] });
      }
      if (url === APPLE_KEYS) {
        return Response.json({ keys: [{ ...publicJwk, kid: "apple-1" }] });
      }
      if (url === APPLE_TOKEN) {
        const form = new URLSearchParams(String(init?.body));
        state.appleCodes.push(form.get("code") ?? "");
        return Response.json(state.appleTokenBody, {
          status: state.appleTokenStatus,
        });
      }
      if (url === APPLE_REVOKE) {
        const form = new URLSearchParams(String(init?.body));
        state.appleRevoked.push(form.get("token") ?? "");
        return new Response(null, { status: 200 });
      }
      throw new Error(`unexpected fetch ${url}`);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const ENV = () =>
  ({
    GOOGLE_NATIVE_CLIENT_IDS: `ios.apps.googleusercontent.com, ${GOOGLE_AUD}`,
    APPLE_TEAM_ID: "TEAM123456",
    APPLE_KEY_ID: "KEY1234567",
    APPLE_PRIVATE_KEY: applePem,
    APPLE_BUNDLE_ID: BUNDLE_ID,
  }) as Partial<AppEnv>;

// The real routes behind the real front-door CSRF middleware. getSession
// throws: these routes must never act on the ambient (cookie) session.
function buildApp(db: Db) {
  return new Hono<AppBindings>()
    .use("*", csrfOriginCheck())
    .use("*", async (c, next) => {
      c.set("db", () => db);
      c.set("getSession", async () => {
        throw new Error("native sign-in read the ambient session");
      });
      await next();
    })
    .route("/api/auth/native", nativeAuthApp);
}

// No Origin header, as from the native app.
async function post(
  db: Db,
  route: string,
  body: unknown,
  opts: { env?: Partial<AppEnv>; headers?: Record<string, string> } = {},
) {
  const res = await buildApp(db).request(
    `/api/auth/native/${route}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "x.test",
        ...opts.headers,
      },
      body: JSON.stringify(body),
    },
    { ...ENV(), ...opts.env } as AppEnv,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );
  const json = (await res.json()) as NativeAuthSuccess & NativeAuthError;
  return { res, status: res.status, json };
}

const refuse = { limit: async () => ({ success: false }) };

describe("native sign-in (real libSQL)", () => {
  let db: Db;

  beforeEach(async () => {
    __clearSessionCache();
    __clearJwksCache();
    captureRequestException.mockClear();
    state.appleTokenStatus = 200;
    state.appleTokenBody = { refresh_token: "apple-refresh-1" };
    state.appleCodes = [];
    state.appleRevoked = [];
    db = await makeTestDb();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function seedPasswordUser(username: string, extra = {}) {
    const { hash } = await import("../src/server-lib/argon2");
    await db.insert(userTable).values({
      id: `id-${username}`,
      username,
      passwordHash: await hash(PASSWORD),
      ...extra,
    });
  }

  async function bearerFor(userId: string) {
    const token = generateSessionToken();
    await createSession(db, token, userId);
    return token;
  }

  async function expectUsableToken(json: NativeAuthSuccess, userId: string) {
    const { session } = await validateSessionToken(db, json.token);
    expect(session?.userId).toBe(userId);
    expect(json.expiresAt).toBe(session?.expiresAt);
    expect(json.user.id).toBe(userId);
  }

  describe("password", () => {
    it("signs up with a token in the body and no cookie", async () => {
      const { res, status, json } = await post(db, "signup", {
        username: "alice1",
        password: PASSWORD,
        confirmPassword: PASSWORD,
      });

      expect(status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(json.user.username).toBe("alice1");
      expect(json.user.hasPassword).toBe(true);
      await expectUsableToken(json, json.user.id);
    });

    it("logs in with a token in the body and no cookie", async () => {
      await seedPasswordUser("alice1");
      const { res, status, json } = await post(db, "login", {
        username: "ALICE1 ",
        password: PASSWORD,
      });

      expect(status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      await expectUsableToken(json, "id-alice1");
    });

    it("answers a wrong password with the website's message", async () => {
      await seedPasswordUser("alice1");
      const { status, json } = await post(db, "login", {
        username: "alice1",
        password: "wrong-password",
      });

      expect(status).toBe(401);
      expect(json).toEqual({
        error: INCORRECT_CREDENTIALS_ERROR,
        code: "invalid_credentials",
      });
      expect(await db.select().from(sessionTable)).toHaveLength(0);
    });

    it("spends the same rate-limit budgets as the website", async () => {
      await seedPasswordUser("alice1");
      const keys: string[] = [];
      const recording = {
        limit: async ({ key }: { key: string }) => {
          keys.push(key);
          return { success: true };
        },
      };
      await post(
        db,
        "login",
        { username: "alice1", password: PASSWORD },
        {
          env: { RL_AUTH: recording, RL_LOGIN_ACCOUNT: recording } as never,
          headers: { "cf-connecting-ip": "203.0.113.9" },
        },
      );
      expect(keys).toEqual(["login:203.0.113.9", "login:u:alice1"]);

      const limited = await post(
        db,
        "login",
        { username: "alice1", password: PASSWORD },
        { env: { RL_AUTH: refuse } as never },
      );
      expect(limited.status).toBe(429);
      expect(limited.json).toEqual({
        error: RATE_LIMIT_ERROR,
        code: "rate_limited",
      });
    });

    // A form or no-cors fetch from another website can send text/plain
    // without a preflight. It must not reach the rate limiter or sign anyone in.
    it("refuses a body that isn't JSON before spending any budget", async () => {
      await seedPasswordUser("alice1");
      const keys: string[] = [];
      const recording = {
        limit: async ({ key }: { key: string }) => {
          keys.push(key);
          return { success: true };
        },
      };

      const { status, json } = await post(
        db,
        "login",
        { username: "alice1", password: PASSWORD },
        {
          env: { RL_AUTH: recording, RL_LOGIN_ACCOUNT: recording } as never,
          headers: { "content-type": "text/plain;charset=UTF-8" },
        },
      );

      expect(status).toBe(400);
      expect(json.code).toBe("invalid_input");
      expect(keys).toEqual([]);
      expect(await db.select().from(sessionTable)).toHaveLength(0);
    });

    it("reveals a suspension only after the right password", async () => {
      await seedPasswordUser("banned1", {
        bannedAt: new Date(),
        banReason: "spam",
      });

      const wrong = await post(db, "login", {
        username: "banned1",
        password: "wrong-password",
      });
      expect(wrong.json.code).toBe("invalid_credentials");

      const right = await post(db, "login", {
        username: "banned1",
        password: PASSWORD,
      });
      expect(right.status).toBe(403);
      expect(right.json).toEqual({
        error: accountSuspendedMessage("spam"),
        code: "suspended",
      });
    });

    it("refuses a taken username", async () => {
      await seedPasswordUser("alice1");
      const { status, json } = await post(db, "signup", {
        username: "alice1",
        password: PASSWORD,
        confirmPassword: PASSWORD,
      });
      expect(status).toBe(409);
      expect(json.code).toBe("username_taken");
    });

    it("refuses a name on the moderator roster like a taken one", async () => {
      const { json } = await post(
        db,
        "signup",
        { username: "modname", password: PASSWORD, confirmPassword: PASSWORD },
        { env: { MODERATOR_USERS: "modname" } },
      );
      expect(json.code).toBe("username_taken");
      expect(await db.select().from(userTable)).toHaveLength(0);
    });
  });

  describe("google", () => {
    beforeEach(() => {
      stubProviders();
    });

    it("registers with a verified ID token", async () => {
      const { status, json, res } = await post(db, "google", {
        idToken: await googleToken(),
        intent: "register",
      });

      expect(status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      await expectUsableToken(json, json.user.id);
      const [account] = await db
        .select({
          userId: accountTable.userId,
          email: accountTable.email,
          picture: accountTable.picture,
        })
        .from(accountTable);
      expect(account).toEqual({
        userId: json.user.id,
        email: "alice@gmail.com",
        picture: "https://lh3.googleusercontent.com/a/alice",
      });
    });

    it("logs in to the linked account", async () => {
      const first = await post(db, "google", {
        idToken: await googleToken(),
        intent: "register",
      });
      const again = await post(db, "google", {
        idToken: await googleToken(),
        intent: "login",
      });

      expect(again.status).toBe(200);
      expect(again.json.user.id).toBe(first.json.user.id);
      expect(again.json.token).not.toBe(first.json.token);
    });

    it("never creates an account from a login", async () => {
      const { status, json } = await post(db, "google", {
        idToken: await googleToken(),
        intent: "login",
      });
      expect(status).toBe(404);
      expect(json.code).toBe("no_account");
      expect(await db.select().from(userTable)).toHaveLength(0);
    });

    it("links to the bearer token's account and hands that token back", async () => {
      await seedPasswordUser("alice1");
      const bearer = await bearerFor("id-alice1");

      const { status, json } = await post(
        db,
        "google",
        { idToken: await googleToken(), intent: "link" },
        { headers: { authorization: `Bearer ${bearer}` } },
      );

      expect(status).toBe(200);
      expect(json.token).toBe(bearer);
      expect(json.user.accounts).toHaveLength(1);
      const [account] = await db
        .select({ userId: accountTable.userId })
        .from(accountTable);
      expect(account?.userId).toBe("id-alice1");
    });

    // These routes skip the Origin check, so a cross-site form post could
    // reach them with a visitor's cookie. A link must not act on it.
    it("refuses to link on the strength of a cookie", async () => {
      await seedPasswordUser("alice1");
      const token = await bearerFor("id-alice1");

      const { status, json } = await post(
        db,
        "google",
        { idToken: await googleToken(), intent: "link" },
        { headers: { cookie: `session=${token}` } },
      );

      expect(status).toBe(401);
      expect(json.code).toBe("unauthorized");
      expect(await db.select().from(accountTable)).toHaveLength(0);
    });

    it("rejects a token issued to another client", async () => {
      const { status, json } = await post(db, "google", {
        idToken: await googleToken({
          aud: "someone-else.apps.googleusercontent.com",
        }),
        intent: "register",
      });
      expect(status).toBe(401);
      expect(json.code).toBe("invalid_token");
      expect(await db.select().from(userTable)).toHaveLength(0);
      expect(captureRequestException).not.toHaveBeenCalled();
    });

    it("rejects an unverified email", async () => {
      const { json } = await post(db, "google", {
        idToken: await googleToken({ email_verified: false }),
        intent: "register",
      });
      expect(json.code).toBe("invalid_token");
      expect(await db.select().from(userTable)).toHaveLength(0);
    });

    it("drops a picture that isn't on Google's CDN", async () => {
      await post(db, "google", {
        idToken: await googleToken({ picture: "https://evil.test/me.png" }),
        intent: "register",
      });
      const [account] = await db
        .select({ picture: accountTable.picture })
        .from(accountTable);
      expect(account?.picture).toBe("");
    });

    it("tells a suspended account why", async () => {
      const first = await post(db, "google", {
        idToken: await googleToken(),
        intent: "register",
      });
      await db
        .update(userTable)
        .set({ bannedAt: new Date(), banReason: "spam" })
        .where(eq(userTable.id, first.json.user.id));

      const { status, json } = await post(db, "google", {
        idToken: await googleToken(),
        intent: "login",
      });
      expect(status).toBe(403);
      expect(json).toEqual({
        error: accountSuspendedMessage("spam"),
        code: "suspended",
      });
    });

    it("answers not_configured, and reports it, without client ids", async () => {
      const fetchMock = stubProviders();
      const { status, json } = await post(
        db,
        "google",
        { idToken: await googleToken(), intent: "register" },
        { env: { GOOGLE_NATIVE_CLIENT_IDS: "" } },
      );
      expect(status).toBe(503);
      expect(json.code).toBe("not_configured");
      expect(captureRequestException).toHaveBeenCalledTimes(1);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("apple", () => {
    beforeEach(() => {
      stubProviders();
    });

    const appleBody = async (
      intent: string,
      over: Record<string, unknown> = {},
    ) => ({
      identityToken: await appleToken(),
      authorizationCode: "apple-code-1",
      nonce: RAW_NONCE,
      intent,
      ...over,
    });

    it("registers and stores the refresh token encrypted", async () => {
      const { status, json, res } = await post(
        db,
        "apple",
        await appleBody("register"),
      );

      expect(status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      await expectUsableToken(json, json.user.id);
      expect(state.appleCodes).toEqual(["apple-code-1"]);

      const [account] = await db
        .select({
          providerId: accountTable.providerId,
          email: accountTable.email,
          picture: accountTable.picture,
          refreshToken: accountTable.refreshToken,
        })
        .from(accountTable);
      expect(account).toMatchObject({
        providerId: "apple",
        email: "x1y2@privaterelay.appleid.com",
        picture: "",
      });
      expect(account?.refreshToken).not.toBe("apple-refresh-1");
      expect(await aesDecrypt(account?.refreshToken ?? "")).toBe(
        "apple-refresh-1",
      );
    });

    it("rejects a token whose nonce isn't the hash of the one sent", async () => {
      const { status, json } = await post(
        db,
        "apple",
        await appleBody("register", { nonce: "another-raw-nonce-000" }),
      );
      expect(status).toBe(401);
      expect(json.code).toBe("invalid_token");
      expect(await db.select().from(userTable)).toHaveLength(0);
    });

    it("rejects a token issued to another app", async () => {
      const { json } = await post(
        db,
        "apple",
        await appleBody("register", {
          identityToken: await appleToken({ aud: "com.example.other" }),
        }),
      );
      expect(json.code).toBe("invalid_token");
      expect(await db.select().from(userTable)).toHaveLength(0);
    });

    it("creates nothing when Apple refuses the authorization code", async () => {
      state.appleTokenStatus = 400;
      state.appleTokenBody = { error: "invalid_grant" };
      const { status, json } = await post(
        db,
        "apple",
        await appleBody("register"),
      );
      expect(status).toBe(401);
      expect(json.code).toBe("invalid_token");
      expect(await db.select().from(userTable)).toHaveLength(0);
    });

    it("still logs in when the code exchange fails", async () => {
      const first = await post(db, "apple", await appleBody("register"));
      state.appleTokenStatus = 400;
      state.appleTokenBody = { error: "invalid_grant" };

      const again = await post(db, "apple", await appleBody("login"));
      expect(again.status).toBe(200);
      expect(again.json.user.id).toBe(first.json.user.id);
    });

    it("links Apple to an account that has Google", async () => {
      const google = await post(db, "google", {
        idToken: await googleToken(),
        intent: "register",
      });

      const { status, json } = await post(
        db,
        "apple",
        await appleBody("link"),
        {
          headers: { authorization: `Bearer ${google.json.token}` },
        },
      );
      expect(status).toBe(200);
      expect(json.user.accounts.map((a) => a.providerId).toSorted()).toEqual([
        "apple",
        "google",
      ]);
    });

    // A token no row holds could never be revoked at account deletion.
    it("revokes the token when a login finds no account", async () => {
      const { json } = await post(db, "apple", await appleBody("login"));

      expect(json.code).toBe("no_account");
      await vi.waitFor(() =>
        expect(state.appleRevoked).toEqual(["apple-refresh-1"]),
      );
    });

    it("revokes the token when the profile already has another Apple ID", async () => {
      const first = await post(db, "apple", await appleBody("register"));
      state.appleTokenBody = { refresh_token: "apple-refresh-2" };

      const { json } = await post(
        db,
        "apple",
        await appleBody("link", {
          identityToken: await appleToken({ sub: "001234.apple-sub.0002" }),
        }),
        { headers: { authorization: `Bearer ${first.json.token}` } },
      );

      expect(json.code).toBe("has_provider");
      await vi.waitFor(() =>
        expect(state.appleRevoked).toEqual(["apple-refresh-2"]),
      );
    });

    // Revoking would withdraw Apple sign-in from the account that owns it.
    it("keeps the token when the Apple ID belongs to another account", async () => {
      await post(db, "apple", await appleBody("register"));
      const google = await post(db, "google", {
        idToken: await googleToken(),
        intent: "register",
      });

      const { json } = await post(db, "apple", await appleBody("link"), {
        headers: { authorization: `Bearer ${google.json.token}` },
      });

      expect(json.code).toBe("already_linked");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(state.appleRevoked).toEqual([]);
    });

    it("answers not_configured, and reports it, without the Apple secrets", async () => {
      const { status, json } = await post(
        db,
        "apple",
        await appleBody("register"),
        { env: { APPLE_PRIVATE_KEY: "" } },
      );
      expect(status).toBe(503);
      expect(json.code).toBe("not_configured");
      expect(captureRequestException).toHaveBeenCalledTimes(1);
    });
  });
});
