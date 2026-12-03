import { contentReportTable } from "@umamin/db/schema/content-report";
import { messageTable } from "@umamin/db/schema/message";
import { noteTable } from "@umamin/db/schema/note";
import { postCommentTable, postTable } from "@umamin/db/schema/post";
import { accountTable, userTable } from "@umamin/db/schema/user";
import { aesEncrypt } from "@umamin/encryption";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readsApp } from "../src/api/routes";
import { __setReadDb } from "../src/api/routes/_shared";
import type { Db } from "../src/server-lib/db";
import type { AppEnv } from "../src/server-lib/env";
import { NOT_FOUND_ERROR } from "../src/server-lib/errors";
import { __clearFlagCache } from "../src/server-lib/flags";
import {
  __clearSessionCache,
  createSession,
  generateSessionToken,
} from "../src/server-lib/session";
import { makeTestDb } from "./helpers/db";

// Node/jsdom pool: exercises the read routes against a REAL in-memory libSQL db
// (via the getDb seam), the same pattern the session suite uses. `caches.default`
// (a workerd global) is stubbed here so public reads can be covered too — the
// real Cache API behaviour lives in the worker-pool suite.

class MemCache {
  store = new Map<string, Response>();
  async match(req: Request): Promise<Response | undefined> {
    const hit = this.store.get(req.url);
    return hit ? hit.clone() : undefined;
  }
  async put(req: Request, res: Response): Promise<void> {
    this.store.set(req.url, res.clone());
  }
}

let memCache: MemCache;

const ctx = {
  waitUntil: (p: Promise<unknown>) => {
    void p;
  },
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

function fetchApp(
  path: string,
  init: RequestInit = {},
  env: Partial<AppEnv> = {},
) {
  const app = new Hono().route("/", readsApp);
  return app.fetch(
    new Request(`https://x.test${path}`, init),
    env as unknown as AppEnv,
    ctx,
  );
}

describe("read routes (real libSQL + stubbed Cache API)", () => {
  let db: Db;

  beforeEach(async () => {
    __clearSessionCache();
    memCache = new MemCache();
    (globalThis as { caches?: unknown }).caches = { default: memCache };
    db = await makeTestDb();
    __setReadDb(() => db);
    __clearFlagCache();
  });

  afterEach(() => {
    __setReadDb(null);
  });

  describe("private read (auth required)", () => {
    it("anonymous → 401 Unauthorized", async () => {
      const res = await fetchApp("/me");
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized" });
    });

    it("authenticated → 200 with the current-user shape", async () => {
      await db.insert(userTable).values({ id: "u1", username: "alice_xyz" });
      const token = generateSessionToken();
      await createSession(db, token, "u1");

      const res = await fetchApp("/me", {
        headers: { cookie: `session=${token}` },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { user?: { username?: string } };
      expect(body.user?.username).toBe("alice_xyz");
    });

    // This payload is dehydrated into the HTML of every signed-in page, so the
    // Google subject id and the owning userId must not ride along with it.
    it("ships only the rendered fields of a linked account", async () => {
      await db.insert(userTable).values({ id: "u2", username: "linked_xyz" });
      await db.insert(accountTable).values({
        providerUserId: "google-sub-123",
        providerId: "google",
        userId: "u2",
        email: "me@example.com",
        picture: "",
      });
      const token = generateSessionToken();
      await createSession(db, token, "u2");

      const res = await fetchApp("/me", {
        headers: { cookie: `session=${token}` },
      });
      const body = (await res.json()) as {
        user?: { accounts?: Record<string, unknown>[] };
      };
      const account = body.user?.accounts?.[0];
      expect(account).toMatchObject({
        providerId: "google",
        email: "me@example.com",
      });
      expect(account).not.toHaveProperty("providerUserId");
      expect(account).not.toHaveProperty("userId");
    });
  });

  // Both flag routes are PRIVATE: /flags/pro is evaluated against the viewer's
  // distinct id, so a shared-cache response would hand one viewer's rollout
  // bucket to every other viewer.
  describe("feature flags read", () => {
    it.each(["/flags", "/flags/pro"])(
      "%s is never cached and does not vary the answer by cache",
      async (path) => {
        const res = await fetchApp(path);
        expect(res.headers.get("cache-control")).toBe(
          "private, no-store, max-age=0",
        );
        expect(res.headers.get("vary")).toBe("Cookie");
      },
    );

    // Fails closed: with no PostHog token configured every surface stays
    // hidden rather than defaulting to visible.
    it("resolves the global flags to hidden when PostHog is unconfigured", async () => {
      const res = await fetchApp("/flags");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        contentModeration: false,
        chat: false,
        dm: false,
      });
    });

    it("resolves the Pro offer to hidden when PostHog is unconfigured", async () => {
      const res = await fetchApp("/flags/pro");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ pro: false });
    });

    it("reflects the forced-on global flags", async () => {
      const res = await fetchApp(
        "/flags",
        {},
        { FLAGS_FORCE_ON: "content-moderation,umamin-chat,umamin-dm" },
      );
      expect(await res.json()).toEqual({
        contentModeration: true,
        chat: true,
        dm: true,
      });
    });

    it("reflects a forced-on Pro offer for a signed-in viewer", async () => {
      await db.insert(userTable).values({ id: "f1", username: "flag_user" });
      const token = generateSessionToken();
      await createSession(db, token, "f1");

      const res = await fetchApp(
        "/flags/pro",
        { headers: { cookie: `session=${token}` } },
        { FLAGS_FORCE_ON: "umamin-pro" },
      );
      expect(await res.json()).toEqual({ pro: true });
    });

    // The rate limiter in withPrivateRead resolves a presented cookie, so the
    // handler's own lookup is only observable on a request without one.
    it("the global flags read makes no session lookup", async () => {
      const dbFor = vi.fn(() => db);
      __setReadDb(dbFor);

      const res = await fetchApp("/flags");
      expect(res.status).toBe(200);
      expect(dbFor).not.toHaveBeenCalled();
    });

    it("answers the global flags for a garbage session cookie", async () => {
      const res = await fetchApp("/flags", {
        headers: { cookie: "session=garbage" },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        contentModeration: false,
        chat: false,
        dm: false,
      });
    });
  });

  describe("public read (Cache API)", () => {
    it("serves cache headers and the second call is served from cache", async () => {
      const first = await fetchApp("/public/notes");
      expect(first.status).toBe(200);
      expect(first.headers.get("cache-control")).toContain("s-maxage=180");
      const firstBody = await first.json();
      expect(firstBody).toHaveProperty("data");

      // The response is now in the (stubbed) Cache API.
      expect(memCache.store.size).toBe(1);

      // Break the db: a second hit that reached the handler would 500. It stays
      // 200 → proof it was served from cache, not recomputed.
      __setReadDb(() => {
        throw new Error("db must not be touched on a cache hit");
      });
      const second = await fetchApp("/public/notes");
      expect(second.status).toBe(200);
      expect(await second.json()).toEqual(firstBody);
    });
  });

  // Every read route has to pass the content-moderation flag down; a route
  // that forgot would silently stay in shadow mode while the flag is on.
  describe("content-moderation labels", () => {
    const ON: Partial<AppEnv> = { FLAGS_FORCE_ON: "content-moderation" };

    beforeEach(async () => {
      await db.insert(userTable).values({ id: "a1", username: "author_xyz" });
      await db.insert(postTable).values({
        id: "p-severe",
        content: "x",
        authorId: "a1",
        modSevere: 95,
        modDrama: 10,
      });
      await db.insert(postCommentTable).values({
        id: "c-drama",
        postId: "p-severe",
        authorId: "a1",
        content: "y",
        modSevere: 5,
        modDrama: 90,
      });
      await db.insert(noteTable).values({
        id: "n-severe",
        userId: "a1",
        content: "z",
        isAnonymous: false,
        modSevere: 99,
        modDrama: 0,
      });
    });

    const labels = async (path: string, env: Partial<AppEnv>) => {
      const body = JSON.stringify(await (await fetchApp(path, {}, env)).json());
      expect(body).not.toMatch(/"mod[A-Z]/);
      return [...body.matchAll(/"moderation":("\w+"|null)/g)].map((m) => m[1]);
    };

    it("labels every public read when the flag is on", async () => {
      expect(await labels("/public/posts?sort=latest", ON)).toContain(
        '"severe"',
      );
      expect(await labels("/public/posts?sort=hot", ON)).not.toContain(
        '"severe"',
      );
      expect(await labels("/public/posts/p-severe", ON)).toEqual(['"severe"']);
      expect(await labels("/public/posts/p-severe/comments", ON)).toEqual([
        '"drama"',
      ]);
      expect(await labels("/public/notes", ON)).toEqual(['"severe"']);
      expect(await labels("/public/user/author_xyz/posts", ON)).toEqual([
        '"severe"',
      ]);
    });

    it("labels nothing in shadow mode", async () => {
      expect(await labels("/public/posts?sort=latest", {})).toEqual(["null"]);
      expect(await labels("/public/notes", {})).toEqual(["null"]);
    });

    it("labels the signed-in reads that fill the shared entry", async () => {
      const token = generateSessionToken();
      await createSession(db, token, "a1");
      const headers = { cookie: `session=${token}` };
      const signedIn = async (path: string) =>
        JSON.stringify(await (await fetchApp(path, { headers }, ON)).json());

      expect(await signedIn("/posts?sort=latest")).toContain(
        '"moderation":"severe"',
      );
      expect(await signedIn("/posts?sort=following")).not.toMatch(/"mod[A-Z]/);
      expect(await signedIn("/posts/p-severe/comments")).toContain(
        '"moderation":"drama"',
      );
      expect(await signedIn("/notes")).toContain('"moderation":"severe"');
    });

    it("labels the author's own note and received messages only while enforced", async () => {
      process.env.AES_256_GCM_KEY = Buffer.from(new Uint8Array(32)).toString(
        "base64",
      );
      await db.update(userTable).set({ messageFilter: true });
      await db.insert(messageTable).values({
        id: "m-severe",
        receiverId: "a1",
        question: "ask me",
        content: await aesEncrypt("w"),
        modSevere: 95,
        modDrama: 10,
      });
      const token = generateSessionToken();
      await createSession(db, token, "a1");
      const headers = { cookie: `session=${token}` };
      const read = async (path: string, env: Partial<AppEnv>) => {
        __clearFlagCache();
        const body = JSON.stringify(
          await (await fetchApp(path, { headers }, env)).json(),
        );
        expect(body).not.toMatch(/"mod[A-Z]/);
        return body;
      };

      expect(await read("/notes/current", ON)).toContain(
        '"moderation":"severe"',
      );
      expect(await read("/messages?type=received", ON)).toContain(
        '"moderation":"severe"',
      );
      // Turning the flag off is the kill switch, even for opted-in receivers.
      expect(await read("/messages?type=received", {})).toContain(
        '"moderation":null',
      );
      expect(await read("/notes/current", {})).toContain('"moderation":null');
    });
  });

  describe("notes payload minimization", () => {
    it("never ships the author id on an anonymous note", async () => {
      await db
        .insert(userTable)
        .values({ id: "anon-author", username: "anon_author" });
      await db.insert(noteTable).values({
        id: "n-anon",
        userId: "anon-author",
        content: "secret",
        isAnonymous: true,
      });

      const res = await fetchApp("/public/notes");
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: Record<string, unknown>[] };
      const note = body.data.find((n) => n.id === "n-anon");
      expect(note).toBeDefined();
      expect(note).not.toHaveProperty("userId");
      expect(note).not.toHaveProperty("user");
    });

    it("keeps the joined author but not the raw id on a signed note", async () => {
      await db
        .insert(userTable)
        .values({ id: "pub-author", username: "pub_author" });
      await db.insert(noteTable).values({
        id: "n-pub",
        userId: "pub-author",
        content: "hello",
        isAnonymous: false,
      });

      const res = await fetchApp("/public/notes");
      const body = (await res.json()) as {
        data: { id: string; user?: { id: string }; userId?: unknown }[];
      };
      const note = body.data.find((n) => n.id === "n-pub");
      expect(note?.user?.id).toBe("pub-author");
      expect(note).not.toHaveProperty("userId");
    });
  });

  describe("message thread read", () => {
    beforeEach(async () => {
      process.env.AES_256_GCM_KEY = Buffer.from(new Uint8Array(32)).toString(
        "base64",
      );
      await db.insert(userTable).values([
        { id: "recv", username: "recv_user" },
        { id: "sender", username: "sender_user" },
        { id: "stranger", username: "stranger_user" },
      ]);
      const { aesEncrypt } = await import("@umamin/encryption");
      const { messageTable, messageReplyTable } =
        await import("@umamin/db/schema/message");
      await db.insert(messageTable).values({
        id: "m1",
        question: "ask me",
        content: await aesEncrypt("hello"),
        reply: await aesEncrypt("first reply"),
        receiverId: "recv",
        senderId: "sender",
      });
      await db.insert(messageReplyTable).values({
        id: "r1",
        messageId: "m1",
        fromSender: true,
        content: await aesEncrypt("follow-up"),
      });
    });

    async function asUser(userId: string) {
      const token = generateSessionToken();
      await createSession(db, token, userId);
      return fetchApp("/messages/m1/thread", {
        headers: { cookie: `session=${token}` },
      });
    }

    it("receiver gets the decrypted thread with the sender de-anonymized fields stripped", async () => {
      const res = await asUser("recv");
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        message: { senderId: string | null; senderReadAt: unknown };
        replies: { content: string; fromSender: boolean }[];
        viewerRole: string;
        threadable: boolean;
      };
      expect(body.viewerRole).toBe("receiver");
      expect(body.threadable).toBe(true);
      expect(body.message.senderId).toBeNull();
      expect(body.message.senderReadAt).toBeNull();
      expect(body.replies).toEqual([
        expect.objectContaining({ content: "follow-up", fromSender: true }),
      ]);
    });

    it("sender gets the thread with the receiver-private fields stripped", async () => {
      const res = await asUser("sender");
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        message: { openedAt: unknown; receiverReadAt: unknown; reply: string };
        viewerRole: string;
      };
      expect(body.viewerRole).toBe("sender");
      expect(body.message.openedAt).toBeNull();
      expect(body.message.receiverReadAt).toBeNull();
      expect(body.message.reply).toBe("first reply");
    });

    it("a non-participant gets 404, not a stripped payload", async () => {
      const res = await asUser("stranger");
      expect(res.status).toBe(404);
    });
  });

  describe("404 / param validation on a dynamic route", () => {
    it("unknown public post id → 404 Not found", async () => {
      const res = await fetchApp("/public/posts/does-not-exist");
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Not found" });
    });

    it("unknown public user → 404 Not found", async () => {
      const res = await fetchApp("/public/user/nobody");
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Not found" });
    });
  });

  describe("moderation reads", () => {
    const MOD_ENV = { MODERATOR_USERS: "u_mod" };
    const SNAPSHOT_TEXT = "private words in a report";
    const PATHS = [
      "/moderation/review",
      "/moderation/dm-reports",
      "/moderation/content-reports",
      "/moderation/ip-denylist",
    ];
    let modToken: string;
    let eveToken: string;

    beforeEach(async () => {
      process.env.AES_256_GCM_KEY = Buffer.from(new Uint8Array(32)).toString(
        "base64",
      );
      await db.insert(userTable).values([
        { id: "mod", username: "u_mod" },
        { id: "eve", username: "u_eve" },
        { id: "pal", username: "u_pal" },
      ]);
      modToken = generateSessionToken();
      eveToken = generateSessionToken();
      await createSession(db, modToken, "mod");
      await createSession(db, eveToken, "eve");

      const { tursoDmStore } = await import("../src/server-lib/dm/store");
      await tursoDmStore({} as AppEnv, () => db).insertReport({
        reporterId: "eve",
        reportedId: "pal",
        threadId: "eve:pal",
        messageSeq: 1,
        reason: "spam",
        entries: [
          { seq: 1, fromReporter: false, text: SNAPSHOT_TEXT, createdAt: 1 },
        ],
      });
      await db.insert(contentReportTable).values({
        kind: "post",
        targetId: "post-1",
        reporterId: "eve",
        reportedId: "pal",
        reason: "harassment",
        snapshot: await aesEncrypt(
          JSON.stringify({
            text: SNAPSHOT_TEXT,
            context: null,
            author: "u_pal",
          }),
        ),
      });
    });

    const asMod = (path: string) =>
      fetchApp(path, { headers: { cookie: `session=${modToken}` } }, MOD_ENV);

    it("hands a moderator open content reports, decrypted", async () => {
      const res = await asMod("/moderation/content-reports");
      const body = (await res.json()) as {
        data: {
          kind: string;
          reason: string;
          reporter: { username: string } | null;
          reported: { username: string } | null;
          snapshot: { text: string; author: string };
        }[];
        nextCursor: string | null;
      };

      expect(body.data).toHaveLength(1);
      expect(body.data[0]).toMatchObject({
        kind: "post",
        reason: "harassment",
        reporter: { username: "u_eve" },
        reported: { username: "u_pal" },
        snapshot: { text: SNAPSHOT_TEXT, author: "u_pal" },
      });
      expect(body.nextCursor).toBeNull();
    });

    it("pages content reports oldest first and leaves out resolved ones", async () => {
      const base = Date.UTC(2026, 0, 1) / 1000;
      const snapshot = await aesEncrypt(
        JSON.stringify({ text: "x", context: null, author: null }),
      );
      await db.insert(contentReportTable).values(
        Array.from({ length: 24 }, (_, i) => ({
          id: `r${String(i).padStart(2, "0")}`,
          kind: "user" as const,
          targetId: `t${i}`,
          reporterId: "eve",
          reason: "spam" as const,
          snapshot,
          // Pairs share a second, so the id breaks the tie.
          createdAt: new Date((base + Math.floor(i / 2)) * 1000),
          resolvedAt: i === 3 ? new Date() : null,
        })),
      );

      type Page = { data: { id: string }[]; nextCursor: string | null };
      const first = (await (
        await asMod("/moderation/content-reports")
      ).json()) as Page;
      expect(first.data).toHaveLength(20);
      expect(first.nextCursor).not.toBeNull();

      const second = (await (
        await asMod(
          `/moderation/content-reports?cursor=${encodeURIComponent(first.nextCursor ?? "")}`,
        )
      ).json()) as Page;
      expect(second.nextCursor).toBeNull();

      const ids = [...first.data, ...second.data].map((r) => r.id);
      const expected = Array.from(
        { length: 24 },
        (_, i) => `r${String(i).padStart(2, "0")}`,
      ).filter((id) => id !== "r03");
      // The seeded report from beforeEach is the newest, so it comes last.
      expect(ids).toEqual([...expected, ids[ids.length - 1]]);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it.each(PATHS)(
      "%s hides itself from a signed-in non-moderator",
      async (path) => {
        const res = await fetchApp(
          path,
          { headers: { cookie: `session=${eveToken}` } },
          MOD_ENV,
        );
        const text = await res.text();

        expect(res.status).toBe(404);
        expect(JSON.parse(text)).toEqual({ error: NOT_FOUND_ERROR });
        expect(text).not.toContain(SNAPSHOT_TEXT);
      },
    );

    it.each(PATHS)("%s hides itself from anonymous callers", async (path) => {
      const res = await fetchApp(path, {}, MOD_ENV);

      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain(SNAPSHOT_TEXT);
    });

    it.each(PATHS)("%s answers a moderator", async (path) => {
      const res = await fetchApp(
        path,
        { headers: { cookie: `session=${modToken}` } },
        MOD_ENV,
      );

      expect(res.status).toBe(200);
    });

    it("hands a moderator the decrypted report snapshot", async () => {
      const res = await fetchApp(
        "/moderation/dm-reports",
        { headers: { cookie: `session=${modToken}` } },
        MOD_ENV,
      );
      const body = (await res.json()) as {
        data: { snapshot: { text: string }[] }[];
      };

      expect(body.data[0]?.snapshot[0]?.text).toBe(SNAPSHOT_TEXT);
    });
  });

  describe("feed cursors", () => {
    it("treats a non-finite latest cursor as page one instead of 500ing", async () => {
      const res = await fetchApp(
        "/public/posts?sort=latest&cursor=Infinity.1.x",
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toHaveProperty("data");
    });

    it("treats a non-finite hot cursor as page one instead of 500ing", async () => {
      const res = await fetchApp(
        "/public/posts?sort=hot&cursor=Infinity.1.2.x",
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toHaveProperty("data");
    });
  });
});

// Hono percent-decodes route params where Next handed them raw, so the `%40`
// strip apps/www shipped no longer sees a literal "%40" — a shared @-prefixed
// profile URL would 404 without the `@` case.
describe("formatUsername", () => {
  it("strips both the encoded and decoded @ prefix", async () => {
    const { formatUsername } = await import("../src/api/routes/_shared");
    expect(formatUsername("%40josh")).toBe("josh");
    expect(formatUsername("@josh")).toBe("josh");
    expect(formatUsername("josh")).toBe("josh");
  });
});
