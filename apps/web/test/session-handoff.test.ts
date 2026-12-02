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

const PAGE = { "sec-fetch-mode": "navigate" };

function buildApp(db: Db) {
  return new Hono<AppBindings>()
    .use("*", async (c, next) => {
      c.set("db", () => db);
      await next();
    })
    .route("/api", sessionHandoffApp);
}

async function get(db: Db, url: string, headers: Record<string, string> = {}) {
  return buildApp(db).request(
    url,
    { headers: { ...PAGE, ...headers } },
    {} as AppEnv,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );
}

function setCookieValue(res: Response, name: string): string | null {
  const match = new RegExp(`(?:^|,\\s*)${name}=([^;]*)`).exec(
    res.headers.get("set-cookie") ?? "",
  );
  return match?.[1] || null;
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

  /** Runs the trip up to claim, as the browser that holds `token`. */
  async function startTrip(path = "/to/josh?ref=1") {
    const handoff = await get(
      db,
      `https://www.umamin.link/api/session/handoff${path}`,
      { cookie: `session=${token}` },
    );
    expect(handoff.status).toBe(302);
    const begin = await get(db, handoff.headers.get("location") ?? "");
    const nonce = setCookieValue(begin, "handoff-nonce");
    expect(nonce).toMatch(/^[0-9a-f]{64}$/);
    // The nonce itself only ever lives in the umamin.app cookie.
    expect(begin.headers.get("location")).not.toContain(nonce ?? "");
    const mint = await get(db, begin.headers.get("location") ?? "", {
      cookie: `session=${token}`,
    });
    const claimUrl = mint.headers.get("location") ?? "";
    return { claimUrl, nonce: nonce ?? "" };
  }

  function claim(claimUrl: string, nonce?: string) {
    return get(db, claimUrl, nonce ? { cookie: `handoff-nonce=${nonce}` } : {});
  }

  it("carries a signed-in browser over and lands on the same page", async () => {
    const { claimUrl, nonce } = await startTrip();
    expect(claimUrl).toMatch(
      /^https:\/\/www\.umamin\.app\/api\/session\/claim\?/,
    );
    // The ticket never carries the session token or the nonce.
    expect(claimUrl).not.toContain(token);
    expect(claimUrl).not.toContain(nonce);

    const res = await claim(claimUrl, nonce);
    expect(res.headers.get("location")).toBe(
      "https://www.umamin.app/to/josh?ref=1",
    );
    const fresh = setCookieValue(res, "session");
    expect((await validateSessionToken(db, fresh ?? "")).user?.id).toBe("u1");

    // The old session is gone, so the umamin.link cookie is dead.
    const old = await db
      .select()
      .from(sessionTable)
      .where(eq(sessionTable.id, await hashSessionToken(token)));
    expect(old).toHaveLength(0);
  });

  // Someone sending their own ticket to another person must not sign that
  // person into the sender's account.
  it("refuses a ticket claimed in another browser", async () => {
    const { claimUrl } = await startTrip();
    expect(setCookieValue(await claim(claimUrl), "session")).toBeNull();
    const otherNonce = "a".repeat(64);
    expect(
      setCookieValue(await claim(claimUrl, otherNonce), "session"),
    ).toBeNull();
    // The session is untouched, so the real owner can still finish.
    const old = await db
      .select()
      .from(sessionTable)
      .where(eq(sessionTable.id, await hashSessionToken(token)));
    expect(old).toHaveLength(1);
  });

  it("works only once", async () => {
    const { claimUrl, nonce } = await startTrip();
    await claim(claimUrl, nonce);
    expect(setCookieValue(await claim(claimUrl, nonce), "session")).toBeNull();
  });

  it("refuses an expired ticket", async () => {
    const { claimUrl, nonce } = await startTrip();
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    try {
      expect(
        setCookieValue(await claim(claimUrl, nonce), "session"),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses a tampered ticket", async () => {
    const { claimUrl, nonce } = await startTrip();
    const url = new URL(claimUrl);
    url.searchParams.set(
      "t",
      `${(url.searchParams.get("t") ?? "").slice(0, -4)}AAAA`,
    );
    expect(
      setCookieValue(await claim(url.toString(), nonce), "session"),
    ).toBeNull();
  });

  it("doesn't carry a banned account over", async () => {
    const { claimUrl, nonce } = await startTrip();
    await db
      .update(userTable)
      .set({ bannedAt: new Date() })
      .where(eq(userTable.id, "u1"));
    expect(setCookieValue(await claim(claimUrl, nonce), "session")).toBeNull();
  });

  it("only claims on www.umamin.app", async () => {
    const { claimUrl, nonce } = await startTrip();
    const wrongHost = claimUrl.replace("www.umamin.app", "evil.example");
    expect(setCookieValue(await claim(wrongHost, nonce), "session")).toBeNull();
  });

  it("sends a signed-out visitor straight to the same page", async () => {
    const res = await get(
      db,
      "https://www.umamin.link/api/session/handoff/feed",
    );
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://www.umamin.app/feed");
  });

  // A stale page's images and scripts also reach the old host.
  it("starts no trip for anything but a page visit", async () => {
    const res = await get(
      db,
      "https://www.umamin.link/api/session/handoff/feed",
      { cookie: `session=${token}`, "sec-fetch-mode": "no-cors" },
    );
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://www.umamin.app/feed");
  });

  // mint binds only nonces that begin issued, never one from the URL.
  it("mints nothing without a pass from umamin.app", async () => {
    for (const query of ["", "&p=forged", `&n=${"a".repeat(64)}`]) {
      const res = await get(
        db,
        `https://www.umamin.link/api/session/mint?next=%2Ffeed${query}`,
        { cookie: `session=${token}` },
      );
      expect(res.headers.get("location")).toBe("https://www.umamin.app/feed");
    }
  });

  it("refuses an expired pass", async () => {
    const handoff = await get(
      db,
      "https://www.umamin.link/api/session/handoff/feed",
      { cookie: `session=${token}` },
    );
    const begin = await get(db, handoff.headers.get("location") ?? "");
    vi.useFakeTimers({ now: Date.now() + 301_000 });
    try {
      const mint = await get(db, begin.headers.get("location") ?? "", {
        cookie: `session=${token}`,
      });
      expect(mint.headers.get("location")).toBe("https://www.umamin.app/feed");
    } finally {
      vi.useRealTimers();
    }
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
