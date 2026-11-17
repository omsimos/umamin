import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// See actions-post.test.ts: stub the wasm-backed argon2 module (unused here).
vi.mock("../src/server-lib/argon2", () => ({
  hash: async () => "",
  verify: async () => false,
}));

// Keeps the real endpoint allowlist; only the network send is faked.
vi.mock("../src/server-lib/push", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/server-lib/push")>();
  return { ...actual, sendPush: vi.fn() };
});

vi.mock("../src/server-lib/posthog", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/server-lib/posthog")>();
  return { ...actual, captureServerException: vi.fn() };
});

import { InvalidSubscriptionError } from "@mmmike/web-push/send";
import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushSubscriptionTable } from "@umamin/db/schema/push-subscription";
import { sessionTable, userTable } from "@umamin/db/schema/user";
import { eq } from "drizzle-orm";
import { ALL_PUSH_CATEGORIES } from "../src/lib/push-prefs";
import type { Db } from "../src/server-lib/db";
import type { AppEnv } from "../src/server-lib/env";
import type { ExpoPushMessage } from "../src/server-lib/expo-push";
import { sendPushForNotification } from "../src/server-lib/notification-push";
import { captureServerException } from "../src/server-lib/posthog";
import { sendPush } from "../src/server-lib/push";
import { clearPushPrefsWithoutDevices } from "../src/server-lib/push-devices";
import { __clearSessionCache } from "../src/server-lib/session";
import { authed, buildApp, callJson } from "./helpers/actions";
import { makeTestDb } from "./helpers/db";
import { ensureAuthedSession, seedPushDevices } from "./helpers/push-devices";

const PHONE = "https://fcm.googleapis.com/fcm/send/phone";
const LAPTOP = "https://fcm.googleapis.com/fcm/send/laptop";

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

const keys = {
  p256dh: b64url(Uint8Array.from({ length: 65 }, (_, i) => (i === 0 ? 4 : 1))),
  auth: b64url(new Uint8Array(16).fill(2)),
};

async function prefsOf(db: Db, id: string) {
  const [row] = await db
    .select({ pushPrefs: userTable.pushPrefs })
    .from(userTable)
    .where(eq(userTable.id, id));
  return row?.pushPrefs;
}

async function devicesOf(db: Db, id: string) {
  const rows = await db
    .select({ endpoint: pushSubscriptionTable.endpoint })
    .from(pushSubscriptionTable)
    .where(eq(pushSubscriptionTable.userId, id));
  return rows.map((r) => r.endpoint).sort();
}

function register(db: Db, userId: string, endpoint: string) {
  return callJson<{ pushPrefs: number } | { error: string }>(
    buildApp(db, authed(userId)),
    "registerPushSubscriptionAction",
    { endpoint, ...keys },
  );
}

function unregister(db: Db, userId: string, endpoint: string) {
  return callJson<{ pushPrefs: number | null } | { error: string }>(
    buildApp(db, authed(userId)),
    "unregisterPushSubscriptionAction",
    { endpoint },
  );
}

describe("push prefs stay in step with the user's devices (real libSQL)", () => {
  let db: Db;

  beforeEach(async () => {
    __clearSessionCache();
    vi.mocked(sendPush).mockReset();
    vi.mocked(captureServerException).mockReset();
    db = await makeTestDb();
    await db.insert(userTable).values([
      { id: "alice", username: "u_alice" },
      { id: "bob", username: "u_bob" },
    ]);
  });

  it("turns every category on when a device registers", async () => {
    const { json } = await register(db, "alice", PHONE);
    expect(json).toEqual({ pushPrefs: ALL_PUSH_CATEGORIES });
    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
    expect(await devicesOf(db, "alice")).toEqual([PHONE]);
  });

  it("keeps prefs on while another device remains, and clears them with the last one", async () => {
    await register(db, "alice", PHONE);
    await register(db, "alice", LAPTOP);

    const first = await unregister(db, "alice", PHONE);
    expect(first.json).toEqual({ pushPrefs: ALL_PUSH_CATEGORIES });
    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);

    const last = await unregister(db, "alice", LAPTOP);
    expect(last.json).toEqual({ pushPrefs: 0 });
    expect(await prefsOf(db, "alice")).toBe(0);
  });

  it("clears the previous account's prefs when its only device moves to another account", async () => {
    await register(db, "bob", PHONE);
    expect(await prefsOf(db, "bob")).toBe(ALL_PUSH_CATEGORIES);

    await register(db, "alice", PHONE);

    expect(await devicesOf(db, "bob")).toEqual([]);
    expect(await prefsOf(db, "bob")).toBe(0);
    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
  });

  it("leaves the previous account on when it still has another device", async () => {
    await register(db, "bob", PHONE);
    await register(db, "bob", LAPTOP);

    await register(db, "alice", PHONE);

    expect(await devicesOf(db, "bob")).toEqual([LAPTOP]);
    expect(await prefsOf(db, "bob")).toBe(ALL_PUSH_CATEGORIES);
  });

  it("does not clear prefs when a user re-registers the same device", async () => {
    await register(db, "alice", PHONE);
    await register(db, "alice", PHONE);
    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
  });

  it("clears prefs when a 404/410 prunes the user's last device", async () => {
    await register(db, "alice", PHONE);
    vi.mocked(sendPush).mockResolvedValue({ ok: false, expired: true });

    await sendPushForNotification(
      db,
      {
        VAPID_PUBLIC_KEY: "public",
        VAPID_PRIVATE_KEY: "private",
      } as unknown as AppEnv,
      { recipientId: "alice", type: "follow" },
    );

    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(await devicesOf(db, "alice")).toEqual([]);
    expect(await prefsOf(db, "alice")).toBe(0);
  });

  it("keeps prefs when a prune leaves another live device", async () => {
    await register(db, "alice", PHONE);
    await register(db, "alice", LAPTOP);
    vi.mocked(sendPush).mockImplementation(async (sub) =>
      sub.endpoint === PHONE ? { ok: false, expired: true } : { ok: true },
    );

    await sendPushForNotification(
      db,
      {
        VAPID_PUBLIC_KEY: "public",
        VAPID_PRIVATE_KEY: "private",
      } as unknown as AppEnv,
      { recipientId: "alice", type: "follow" },
    );

    expect(await devicesOf(db, "alice")).toEqual([LAPTOP]);
    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
  });

  it("refuses a p256dh key that is not a 65-byte uncompressed point", async () => {
    const { json } = await callJson<{ pushPrefs: number } | { error: string }>(
      buildApp(db, authed("alice")),
      "registerPushSubscriptionAction",
      { endpoint: PHONE, p256dh: "p256dh-key", auth: keys.auth },
    );
    expect(json).toHaveProperty("error");
    expect(await devicesOf(db, "alice")).toEqual([]);
  });

  it("refuses an auth secret shorter than 16 bytes", async () => {
    const { json } = await callJson<{ pushPrefs: number } | { error: string }>(
      buildApp(db, authed("alice")),
      "registerPushSubscriptionAction",
      {
        endpoint: PHONE,
        p256dh: keys.p256dh,
        auth: b64url(new Uint8Array(15).fill(2)),
      },
    );
    expect(json).toHaveProperty("error");
    expect(await devicesOf(db, "alice")).toEqual([]);
  });

  it("prunes a device whose stored keys the push library rejects", async () => {
    await db.insert(pushSubscriptionTable).values({
      userId: "alice",
      endpoint: PHONE,
      p256dh: "p256dh-key",
      auth: "auth-key",
    });
    await db
      .update(userTable)
      .set({ pushPrefs: ALL_PUSH_CATEGORIES })
      .where(eq(userTable.id, "alice"));
    vi.mocked(sendPush).mockRejectedValue(
      new InvalidSubscriptionError("bad key"),
    );

    await sendPushForNotification(
      db,
      {
        VAPID_PUBLIC_KEY: "public",
        VAPID_PRIVATE_KEY: "private",
      } as unknown as AppEnv,
      { recipientId: "alice", type: "follow" },
    );

    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(await devicesOf(db, "alice")).toEqual([]);
    expect(await prefsOf(db, "alice")).toBe(0);
    expect(captureServerException).not.toHaveBeenCalled();
  });
});

describe("streak reminder switch (real libSQL)", () => {
  let db: Db;

  const set = (userId: string, enabled: boolean) =>
    callJson<{ streakPushOff: boolean } | { error: string }>(
      buildApp(db, authed(userId)),
      "setStreakPushAction",
      { enabled },
    );

  async function streakPushOff(id: string) {
    const [row] = await db
      .select({ off: userTable.streakPushOff })
      .from(userTable)
      .where(eq(userTable.id, id));
    return row?.off;
  }

  beforeEach(async () => {
    __clearSessionCache();
    db = await makeTestDb();
    await db.insert(userTable).values({ id: "alice", username: "u_alice" });
  });

  it("sets the value the switch shows, so repeating a tap changes nothing", async () => {
    await register(db, "alice", PHONE);

    expect((await set("alice", false)).json).toEqual({ streakPushOff: true });
    expect((await set("alice", false)).json).toEqual({ streakPushOff: true });
    expect((await set("alice", true)).json).toEqual({ streakPushOff: false });
    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
  });

  it("keeps the opt-out when push turns off with the last device and back on", async () => {
    await register(db, "alice", PHONE);
    await set("alice", false);

    await unregister(db, "alice", PHONE);
    expect(await prefsOf(db, "alice")).toBe(0);
    await register(db, "alice", LAPTOP);

    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
    expect(await streakPushOff("alice")).toBe(true);
  });
});

describe("native app devices (real libSQL)", () => {
  let db: Db;
  const IPHONE = "ExponentPushToken[iphone]";
  const PIXEL = "ExpoPushToken[pixel]";
  const VAPID_ENV = {
    VAPID_PUBLIC_KEY: "public",
    VAPID_PRIVATE_KEY: "private",
  } as unknown as AppEnv;
  const NO_VAPID_ENV = {} as AppEnv;

  const registerDevice = async (
    userId: string,
    token: string,
    platform = "ios",
  ) => {
    await ensureAuthedSession(db, userId);
    return callJson<{ pushPrefs: number } | { error: string }>(
      buildApp(db, authed(userId)),
      "registerPushDeviceAction",
      { token, platform },
    );
  };

  const unregisterDevice = (userId: string, token: string) =>
    callJson<{ pushPrefs: number } | { error: string }>(
      buildApp(db, authed(userId)),
      "unregisterPushDeviceAction",
      { token },
    );

  async function tokensOf(id: string) {
    const rows = await db
      .select({ token: pushDeviceTable.token })
      .from(pushDeviceTable)
      .where(eq(pushDeviceTable.userId, id));
    return rows.map((r) => r.token).sort();
  }

  // Expo answers each message with the ticket this picks for its token.
  let ticketFor: (to: string) => { status: string; details?: object };
  const expoFetch = vi.fn(async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(init.body as string) as ExpoPushMessage[];
    return Response.json({ data: sent.map((m) => ticketFor(m.to)) });
  });
  const expoSent = () =>
    expoFetch.mock.calls.flatMap(
      ([, init]) => JSON.parse(init.body as string) as ExpoPushMessage[],
    );

  beforeEach(async () => {
    __clearSessionCache();
    vi.mocked(sendPush).mockReset();
    vi.mocked(sendPush).mockResolvedValue({ ok: true });
    vi.mocked(captureServerException).mockReset();
    expoFetch.mockClear();
    ticketFor = () => ({ status: "ok" });
    vi.stubGlobal("fetch", expoFetch);
    db = await makeTestDb();
    await db.insert(userTable).values([
      { id: "alice", username: "u_alice" },
      { id: "bob", username: "u_bob" },
    ]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("register and unregister", () => {
    // A password change or ban elsewhere ends the session without the app
    // calling logout. The phone registered under it must stop getting pushes.
    it("drops a phone when the session that registered it ends", async () => {
      await registerDevice("alice", IPHONE);
      await registerDevice("bob", PIXEL);

      await db.delete(sessionTable).where(eq(sessionTable.id, "sess-alice"));

      expect(await tokensOf("alice")).toEqual([]);
      expect(await tokensOf("bob")).toEqual([PIXEL]);
    });

    it("turns every category on when a phone registers", async () => {
      const { json } = await registerDevice("alice", IPHONE);
      expect(json).toEqual({ pushPrefs: ALL_PUSH_CATEGORIES });
      expect(await tokensOf("alice")).toEqual([IPHONE]);
      expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
    });

    it.each([
      ["a web endpoint", PHONE],
      ["a bare id", "abc123"],
      ["an empty token", "ExponentPushToken[]"],
      ["an overlong token", `ExponentPushToken[${"a".repeat(260)}]`],
    ])("refuses %s as a token", async (_label, token) => {
      const { json } = await registerDevice("alice", token);
      expect(json).toHaveProperty("error");
      expect(await tokensOf("alice")).toEqual([]);
    });

    it("refuses an unknown platform", async () => {
      const { json } = await registerDevice("alice", IPHONE, "web");
      expect(json).toHaveProperty("error");
    });

    it("moves a phone to the account that signs in on it, clearing the previous one's prefs", async () => {
      await registerDevice("bob", IPHONE);
      await registerDevice("alice", IPHONE);

      expect(await tokensOf("bob")).toEqual([]);
      expect(await tokensOf("alice")).toEqual([IPHONE]);
      expect(await prefsOf(db, "bob")).toBe(0);
      expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
    });

    it("leaves the previous account on when it still has a browser", async () => {
      await register(db, "bob", PHONE);
      await registerDevice("bob", IPHONE);

      await registerDevice("alice", IPHONE);

      expect(await devicesOf(db, "bob")).toEqual([PHONE]);
      expect(await prefsOf(db, "bob")).toBe(ALL_PUSH_CATEGORIES);
    });

    it("clears prefs with the last device, counting browsers and phones together", async () => {
      await registerDevice("alice", IPHONE);
      await register(db, "alice", PHONE);

      expect((await unregisterDevice("alice", IPHONE)).json).toEqual({
        pushPrefs: ALL_PUSH_CATEGORIES,
      });
      expect((await unregister(db, "alice", PHONE)).json).toEqual({
        pushPrefs: 0,
      });
    });

    it("can't unregister another account's phone", async () => {
      await registerDevice("bob", IPHONE);
      await unregisterDevice("alice", IPHONE);
      expect(await tokensOf("bob")).toEqual([IPHONE]);
    });
  });

  describe("the 20-device cap across browsers and phones", () => {
    const old = (minutesAgo: number) =>
      new Date(Date.now() - minutesAgo * 60_000);

    it("drops the oldest browser when a phone registers past the cap", async () => {
      await db.insert(pushSubscriptionTable).values(
        Array.from({ length: 20 }, (_, i) => ({
          userId: "alice",
          endpoint: `https://fcm.googleapis.com/fcm/send/b${i}`,
          ...keys,
          createdAt: old(100 - i),
        })),
      );

      await registerDevice("alice", IPHONE);

      const browsers = await devicesOf(db, "alice");
      expect(await tokensOf("alice")).toEqual([IPHONE]);
      expect(browsers).toHaveLength(19);
      expect(browsers).not.toContain("https://fcm.googleapis.com/fcm/send/b0");
    });

    it("drops the oldest phone when a browser registers past the cap", async () => {
      await seedPushDevices(
        db,
        Array.from({ length: 20 }, (_, i) => ({
          userId: "alice",
          token: `ExponentPushToken[p${i}]`,
          platform: "android" as const,
          createdAt: old(100 - i),
        })),
      );

      await register(db, "alice", PHONE);

      const phones = await tokensOf("alice");
      expect(await devicesOf(db, "alice")).toEqual([PHONE]);
      expect(phones).toHaveLength(19);
      expect(phones).not.toContain("ExponentPushToken[p0]");
    });

    it("counts a phone that registers again as new", async () => {
      await registerDevice("alice", IPHONE);
      await db
        .update(pushDeviceTable)
        .set({ createdAt: old(1000) })
        .where(eq(pushDeviceTable.token, IPHONE));
      await db.insert(pushSubscriptionTable).values(
        Array.from({ length: 19 }, (_, i) => ({
          userId: "alice",
          endpoint: `https://fcm.googleapis.com/fcm/send/b${i}`,
          ...keys,
          createdAt: old(100 - i),
        })),
      );

      await registerDevice("alice", IPHONE);
      await registerDevice("alice", PIXEL);

      expect(await tokensOf("alice")).toEqual([PIXEL, IPHONE].sort());
      expect(await devicesOf(db, "alice")).toHaveLength(18);
    });
  });

  it("keeps prefs for a user whose only device is a phone", async () => {
    await registerDevice("alice", IPHONE);

    await db.batch([
      clearPushPrefsWithoutDevices(db, eq(userTable.id, "alice")),
    ]);
    // A browser unregister that finds no browser runs the same check.
    await unregister(db, "alice", PHONE);

    expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
  });

  describe("notification fan-out", () => {
    it("sends to browsers and phones together", async () => {
      await register(db, "alice", PHONE);
      await registerDevice("alice", IPHONE);

      await sendPushForNotification(db, VAPID_ENV, {
        recipientId: "alice",
        type: "follow",
        actorId: "bob",
      });

      expect(sendPush).toHaveBeenCalledTimes(1);
      expect(expoSent()).toEqual([
        expect.objectContaining({
          to: IPHONE,
          title: "@u_bob started following you",
          data: { url: "/user/u_bob", tag: "follow:" },
        }),
      ]);
    });

    it("still reaches phones without VAPID keys, and skips only the browsers", async () => {
      await register(db, "alice", PHONE);
      await registerDevice("alice", IPHONE);

      await sendPushForNotification(db, NO_VAPID_ENV, {
        recipientId: "alice",
        type: "message",
      });

      expect(sendPush).not.toHaveBeenCalled();
      expect(expoSent()).toEqual([
        expect.objectContaining({
          to: IPHONE,
          title: "You received an anonymous message",
          data: { url: "/inbox", tag: "message:" },
        }),
      ]);
    });

    it("sends nothing to native when the user has only browsers", async () => {
      await register(db, "alice", PHONE);

      await sendPushForNotification(db, VAPID_ENV, {
        recipientId: "alice",
        type: "follow",
      });

      expect(sendPush).toHaveBeenCalledTimes(1);
      expect(expoFetch).not.toHaveBeenCalled();
    });

    it("pushes a DM to the phone, linking to the chat", async () => {
      await registerDevice("alice", IPHONE);

      await sendPushForNotification(db, NO_VAPID_ENV, {
        recipientId: "alice",
        type: "dm",
        actorId: "bob",
      });

      expect(expoSent()).toEqual([
        expect.objectContaining({
          title: "@u_bob sent you a message",
          data: { url: "/inbox/chats/u_bob", tag: "dm:" },
        }),
      ]);
    });

    it("respects a user who turned push off", async () => {
      await registerDevice("alice", IPHONE);
      await db
        .update(userTable)
        .set({ pushPrefs: 0 })
        .where(eq(userTable.id, "alice"));

      await sendPushForNotification(db, NO_VAPID_ENV, {
        recipientId: "alice",
        type: "follow",
      });

      expect(expoFetch).not.toHaveBeenCalled();
    });

    it("prunes a phone Expo no longer knows, with prefs when it was the last device", async () => {
      await registerDevice("alice", IPHONE);
      ticketFor = () => ({
        status: "error",
        details: { error: "DeviceNotRegistered" },
      });

      await sendPushForNotification(db, NO_VAPID_ENV, {
        recipientId: "alice",
        type: "follow",
      });

      expect(await tokensOf("alice")).toEqual([]);
      expect(await prefsOf(db, "alice")).toBe(0);
      expect(captureServerException).not.toHaveBeenCalled();
    });

    it("keeps prefs when a pruned phone leaves another device", async () => {
      await register(db, "alice", PHONE);
      await registerDevice("alice", IPHONE);
      await registerDevice("alice", PIXEL);
      ticketFor = (to) =>
        to === IPHONE
          ? { status: "error", details: { error: "DeviceNotRegistered" } }
          : { status: "ok" };

      await sendPushForNotification(db, VAPID_ENV, {
        recipientId: "alice",
        type: "follow",
      });

      expect(await tokensOf("alice")).toEqual([PIXEL]);
      expect(await prefsOf(db, "alice")).toBe(ALL_PUSH_CATEGORIES);
    });

    it("keeps the phone and reports when Expo rejects our credentials", async () => {
      await registerDevice("alice", IPHONE);
      ticketFor = () => ({
        status: "error",
        details: { error: "InvalidCredentials" },
      });

      await sendPushForNotification(db, NO_VAPID_ENV, {
        recipientId: "alice",
        type: "follow",
      });

      expect(await tokensOf("alice")).toEqual([IPHONE]);
      expect(captureServerException).toHaveBeenCalledWith(
        expect.anything(),
        undefined,
        expect.any(Error),
        { properties: { push: "expo rejected", type: "follow" } },
      );
    });
  });
});
