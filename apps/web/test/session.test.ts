import { type Client, LibsqlError } from "@libsql/client";
import { sessionTable, userTable } from "@umamin/db/schema/user";
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../src/server-lib/db";
import { runInRequestScope } from "../src/server-lib/request-scope";
import {
  __clearSessionCache,
  __MICRO_CACHE_MAX_ENTRIES,
  __sessionCacheSize,
  createSession,
  generateSessionToken,
  invalidateSession,
  invalidateUserSessions,
  readBearerToken,
  resolveSession,
  hashSessionToken,
  validateSessionToken,
} from "../src/server-lib/session";
import { makeTestDb } from "./helpers/db";

// Real in-memory libSQL (see helpers/db.ts) — session SQL is exercised for real.

const TTL_MS = 1000 * 60 * 60 * 24 * 30;

async function seedUser(
  db: Db,
  id: string,
  extra: Record<string, unknown> = {},
) {
  await db.insert(userTable).values({ id, username: `u_${id}`, ...extra });
}

describe("session core (real libSQL)", () => {
  let db: Db;

  beforeEach(async () => {
    __clearSessionCache();
    db = await makeTestDb();
  });

  it("creates a session and validates the token (read-your-writes)", async () => {
    await seedUser(db, "user1");
    const token = generateSessionToken();
    const session = await createSession(db, token, "user1");
    expect(session.id).toBe(await hashSessionToken(token));

    const result = await validateSessionToken(db, token);
    expect(result.session?.userId).toBe("user1");
    expect(result.user?.username).toBe("u_user1");
  });

  // A Worker can deploy before its migration lands. The lookup must not name
  // columns the session never reads, or that window fails every signed-in
  // request. Dropping an unrelated column stands in for "column not there yet".
  it("validates a session when the database lacks a user column it doesn't read", async () => {
    await seedUser(db, "user1");
    const token = generateSessionToken();
    await createSession(db, token, "user1");
    await db.run(sql.raw("ALTER TABLE `user` DROP COLUMN `music_title`"));
    __clearSessionCache();

    const result = await validateSessionToken(db, token);
    expect(result.session?.userId).toBe("user1");
    expect(result.user?.username).toBe("u_user1");
  });

  // The micro-cache only holds settled results, so concurrent validations of
  // the same token used to each issue their own Turso read. Route loaders that
  // run in parallel (the feed) hit exactly that case.
  it("collapses concurrent validations of one token within a request", async () => {
    await seedUser(db, "user1");
    const token = generateSessionToken();
    await createSession(db, token, "user1");
    __clearSessionCache();

    let selects = 0;
    const instrumented = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === "select") selects += 1;
        return Reflect.get(target, prop, receiver);
      },
    }) as Db;

    const results = await runInRequestScope(() =>
      Promise.all(
        Array.from({ length: 5 }, () =>
          validateSessionToken(instrumented, token),
        ),
      ),
    );

    expect(selects).toBe(1);
    for (const result of results) {
      expect(result.session?.userId).toBe("user1");
    }
  });

  it("does not let a collapsed lookup outlive an invalidation", async () => {
    await seedUser(db, "user1");
    const token = generateSessionToken();
    await createSession(db, token, "user1");

    expect((await validateSessionToken(db, token)).session).not.toBeNull();
    await invalidateUserSessions(db, "user1");
    expect((await validateSessionToken(db, token)).session).toBeNull();
  });

  // Every authed request starts with this lookup, so a single dropped Turso
  // response used to fail the whole request with a 500.
  it("survives one transient gateway error on the lookup", async () => {
    await seedUser(db, "user1");
    const token = generateSessionToken();
    await createSession(db, token, "user1");
    __clearSessionCache();

    const client = (db as unknown as { $client: Client }).$client;
    const execute = client.execute.bind(client);
    const spy = vi
      .spyOn(client, "execute")
      .mockRejectedValueOnce(
        new LibsqlError("Server returned HTTP status 502", "SERVER_ERROR"),
      )
      .mockImplementation(execute);

    const result = await validateSessionToken(db, token);
    expect(result.session?.userId).toBe("user1");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("does not retry a lookup that fails for a non-transient reason", async () => {
    const token = generateSessionToken();
    const client = (db as unknown as { $client: Client }).$client;
    const spy = vi
      .spyOn(client, "execute")
      .mockRejectedValue(new LibsqlError("no such table", "SQLITE_ERROR"));

    await expect(validateSessionToken(db, token)).rejects.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("returns null for an unknown token", async () => {
    const result = await validateSessionToken(db, generateSessionToken());
    expect(result).toEqual({ session: null, user: null });
  });

  it("deletes and rejects an expired session", async () => {
    await seedUser(db, "user2");
    const token = generateSessionToken();
    const id = await hashSessionToken(token);
    await db.insert(sessionTable).values({
      id,
      userId: "user2",
      expiresAt: Date.now() - 1000,
    });

    const result = await validateSessionToken(db, token);
    expect(result).toEqual({ session: null, user: null });

    const rows = await db
      .select()
      .from(sessionTable)
      .where(eq(sessionTable.id, id));
    expect(rows).toHaveLength(0);
  });

  it("rejects a banned account (full lockout)", async () => {
    await seedUser(db, "user3", { bannedAt: new Date() });
    const token = generateSessionToken();
    await createSession(db, token, "user3");
    __clearSessionCache();

    const result = await validateSessionToken(db, token);
    expect(result).toEqual({ session: null, user: null });
  });

  it("slides expiry forward inside the 15-day renewal window", async () => {
    await seedUser(db, "user4");
    const token = generateSessionToken();
    const id = await hashSessionToken(token);
    // Expires in 10 days → inside the 15-day threshold → should renew to ~30d.
    const soon = Date.now() + 1000 * 60 * 60 * 24 * 10;
    await db
      .insert(sessionTable)
      .values({ id, userId: "user4", expiresAt: soon });

    await validateSessionToken(db, token);

    const [row] = await db
      .select()
      .from(sessionTable)
      .where(eq(sessionTable.id, id));
    expect(row.expiresAt).toBeGreaterThan(soon);
    expect(row.expiresAt).toBeGreaterThan(Date.now() + TTL_MS - 5000);
  });

  // The renewal and expiry writes are idempotent housekeeping; a dropped Turso
  // response on them must not fail a request whose lookup already succeeded.
  function failSecondExecute() {
    const client = (db as unknown as { $client: Client }).$client;
    const execute = client.execute.bind(client);
    return vi
      .spyOn(client, "execute")
      .mockImplementationOnce(execute)
      .mockRejectedValueOnce(
        new LibsqlError("Server returned HTTP status 502", "SERVER_ERROR"),
      )
      .mockImplementation(execute);
  }

  it("keeps the session when the renewal write fails", async () => {
    await seedUser(db, "user4");
    const token = generateSessionToken();
    const id = await hashSessionToken(token);
    const soon = Date.now() + 1000 * 60 * 60 * 24 * 10;
    await db
      .insert(sessionTable)
      .values({ id, userId: "user4", expiresAt: soon });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = failSecondExecute();

    const result = await validateSessionToken(db, token);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(result.session?.userId).toBe("user4");
    expect(result.session?.expiresAt).toBe(soon);
    error.mockRestore();
  });

  it("signs out an expired session when its delete fails", async () => {
    await seedUser(db, "user2");
    const token = generateSessionToken();
    const id = await hashSessionToken(token);
    await db
      .insert(sessionTable)
      .values({ id, userId: "user2", expiresAt: Date.now() - 1000 });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // The delete runs in a batch with the push-prefs check.
    const client = (db as unknown as { $client: Client }).$client;
    const spy = vi
      .spyOn(client, "batch")
      .mockRejectedValueOnce(
        new LibsqlError("Server returned HTTP status 502", "SERVER_ERROR"),
      );

    await expect(validateSessionToken(db, token)).resolves.toEqual({
      session: null,
      user: null,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("invalidateSession removes the row", async () => {
    await seedUser(db, "user5");
    const token = generateSessionToken();
    const session = await createSession(db, token, "user5");
    await invalidateSession(db, session.id, "user5");
    expect(await validateSessionToken(db, token)).toEqual({
      session: null,
      user: null,
    });
  });

  it("invalidateUserSessions revokes every session (force logout)", async () => {
    await seedUser(db, "user6");
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    await createSession(db, t1, "user6");
    await createSession(db, t2, "user6");

    await invalidateUserSessions(db, "user6");
    expect((await validateSessionToken(db, t1)).session).toBeNull();
    expect((await validateSessionToken(db, t2)).session).toBeNull();
  });

  // The micro-cache is module state in an isolate that can live for hours, so it
  // must not grow with every session it has ever seen.
  it("bounds the in-isolate session cache", async () => {
    await seedUser(db, "user_cache");
    const overflow = __MICRO_CACHE_MAX_ENTRIES + 20;

    for (let i = 0; i < overflow; i += 1) {
      const token = generateSessionToken();
      await createSession(db, token, "user_cache");
      await validateSessionToken(db, token);
    }

    expect(__sessionCacheSize()).toBeLessThanOrEqual(__MICRO_CACHE_MAX_ENTRIES);
  });

  describe("resolveSession (dual auth)", () => {
    function appFor(db: Db) {
      return new Hono().get("/whoami", async (c) => {
        const r = await resolveSession(c, db);
        return c.json({ source: r.source, userId: r.session?.userId ?? null });
      });
    }

    it("reads the session cookie and marks source=cookie", async () => {
      await seedUser(db, "user7");
      const token = generateSessionToken();
      await createSession(db, token, "user7");

      const res = await appFor(db).request("/whoami", {
        headers: { cookie: `session=${token}` },
      });
      expect(await res.json()).toEqual({ source: "cookie", userId: "user7" });
    });

    it("reads a bearer token and marks source=bearer", async () => {
      await seedUser(db, "user8");
      const token = generateSessionToken();
      await createSession(db, token, "user8");

      const res = await appFor(db).request("/whoami", {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(await res.json()).toEqual({ source: "bearer", userId: "user8" });
    });

    // The native sign-in routes skip CSRF, so the viewer they act on must come
    // from a header a browser never attaches by itself.
    it("readBearerToken returns the bearer token and never the cookie", async () => {
      const app = new Hono().get("/token", (c) =>
        c.json({ token: readBearerToken(c) }),
      );

      const bearer = await app.request("/token", {
        headers: { authorization: "Bearer app-token", cookie: "session=web" },
      });
      expect(await bearer.json()).toEqual({ token: "app-token" });

      const cookieOnly = await app.request("/token", {
        headers: { cookie: "session=web" },
      });
      expect(await cookieOnly.json()).toEqual({ token: null });
    });

    it("returns no session when neither credential is present", async () => {
      const res = await appFor(db).request("/whoami");
      expect(await res.json()).toEqual({ source: null, userId: null });
    });
  });
});
