import { sessionTable, userTable } from "@umamin/db/schema/user";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

// aesEncrypt/aesDecrypt read the key from process.env. 32 zero bytes.
process.env.AES_256_GCM_KEY = Buffer.from(new Uint8Array(32)).toString(
  "base64",
);

vi.mock("../src/server-lib/posthog", () => ({
  captureRequestException: vi.fn(),
  captureServerException: vi.fn(),
}));

import { safeNext, sessionHandoffApp } from "../src/api/session-handoff";
import type { AppBindings } from "../src/server-lib/context";
import type { Db } from "../src/server-lib/db";
import type { AppEnv } from "../src/server-lib/env";
import {
  __clearSessionCache,
  createSession,
  generateSessionToken,
  hashSessionToken,
  validateSessionToken,
} from "../src/server-lib/session";
import { makeTestDb } from "./helpers/db";

const UA = "Mozilla/5.0 (Linux; Android 16) Chrome/140";
const NAVIGATE = {
  "sec-fetch-mode": "navigate",
  "user-agent": UA,
  "cf-connecting-ip": "203.0.113.7",
};

function buildApp(db: Db) {
  return new Hono<AppBindings>()
    .use("*", async (c, next) => {
      c.set("db", () => db);
      await next();
    })
    .route("/api", sessionHandoffApp);
}

async function get(db: Db, url: string, headers: Record<string, string>) {
  return buildApp(db).request(
    url,
    { headers },
    {} as AppEnv,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );
}

// The session cookie the response set, outside production.
function cookieToken(res: Response): string | null {
  const match = /(?:^|,\s*)session=([^;]+)/.exec(
    res.headers.get("set-cookie") ?? "",
  );
  return match?.[1] ?? null;
}

describe("session handoff from umamin.link to umamin.app", () => {
  let db: Db;
  let token: string;

  beforeEach(async () => {
    __clearSessionCache();
    db = await makeTestDb();
    await db.insert(userTable).values({ id: "u1", username: "josh" });
    token = generateSessionToken();
    await createSession(db, token, "u1");
  });

  async function handoff(path = "/to/josh?ref=1", extra = {}) {
    return get(db, `https://www.umamin.link/api/session/handoff${path}`, {
      ...NAVIGATE,
      cookie: `session=${token}`,
      ...extra,
    });
  }

  async function claim(location: string, extra = {}) {
    return get(db, location, { ...NAVIGATE, ...extra });
  }

  it("carries a signed-in browser over and lands on the same page", async () => {
    const first = await handoff();
    expect(first.status).toBe(302);
    const claimUrl = first.headers.get("location") ?? "";
    expect(claimUrl).toMatch(
      /^https:\/\/www\.umamin\.app\/api\/session\/claim\?/,
    );
    // The ticket never carries the session token itself.
    expect(claimUrl).not.toContain(token);

    const second = await claim(claimUrl);
    expect(second.status).toBe(302);
    expect(second.headers.get("location")).toBe(
      "https://www.umamin.app/to/josh?ref=1",
    );
    const fresh = cookieToken(second);
    expect(fresh).toBeTruthy();
    expect((await validateSessionToken(db, fresh ?? "")).user?.id).toBe("u1");

    // The old session is gone, so the umamin.link cookie is dead.
    const old = await db
      .select()
      .from(sessionTable)
      .where(eq(sessionTable.id, await hashSessionToken(token)));
    expect(old).toHaveLength(0);
  });

  it("works only once", async () => {
    const claimUrl = (await handoff()).headers.get("location") ?? "";
    await claim(claimUrl);
    const again = await claim(claimUrl);
    expect(cookieToken(again)).toBeNull();
    expect(again.headers.get("location")).toBe(
      "https://www.umamin.app/to/josh?ref=1",
    );
  });

  // Someone sending their own ticket to another person must not sign that
  // person into the sender's account.
  it("refuses a ticket in another browser", async () => {
    const claimUrl = (await handoff()).headers.get("location") ?? "";
    const other = await claim(claimUrl, {
      "user-agent": "Mozilla/5.0 (iPhone) Safari/18",
    });
    expect(cookieToken(other)).toBeNull();
    const elsewhere = await claim(claimUrl, {
      "cf-connecting-ip": "198.51.100.20",
    });
    expect(cookieToken(elsewhere)).toBeNull();
  });

  it("refuses an expired ticket", async () => {
    const claimUrl = (await handoff()).headers.get("location") ?? "";
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    try {
      expect(cookieToken(await claim(claimUrl))).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses a tampered ticket", async () => {
    const claimUrl = new URL((await handoff()).headers.get("location") ?? "");
    const t = claimUrl.searchParams.get("t") ?? "";
    claimUrl.searchParams.set("t", `${t.slice(0, -4)}AAAA`);
    expect(cookieToken(await claim(claimUrl.toString()))).toBeNull();
  });

  it("sends a signed-out visitor straight to the same page", async () => {
    const res = await get(
      db,
      "https://www.umamin.link/api/session/handoff/feed",
      NAVIGATE,
    );
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://www.umamin.app/feed");
  });

  // A stale page's images and scripts also reach the old host.
  it("mints no ticket for anything but a page visit", async () => {
    const res = await handoff("/feed", { "sec-fetch-mode": "no-cors" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://www.umamin.app/feed");
  });

  it("doesn't carry a banned account over", async () => {
    const claimUrl = (await handoff()).headers.get("location") ?? "";
    await db
      .update(userTable)
      .set({ bannedAt: new Date() })
      .where(eq(userTable.id, "u1"));
    expect(cookieToken(await claim(claimUrl))).toBeNull();
  });

  it("only claims on www.umamin.app", async () => {
    const claimUrl = (await handoff()).headers.get("location") ?? "";
    const wrongHost = claimUrl.replace("www.umamin.app", "evil.example");
    expect(cookieToken(await claim(wrongHost))).toBeNull();
  });
});

describe("safeNext", () => {
  it("keeps a path on the site", () => {
    expect(safeNext("/to/josh?x=1")).toBe("/to/josh?x=1");
  });

  it("drops anything that could leave the site or loop", () => {
    expect(safeNext("//evil.example/x")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("/api/session/claim?t=x")).toBe("/");
  });
});
