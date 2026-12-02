import { ALL_PUSH_CATEGORIES } from "@umamin/contracts/push-prefs";
import { pushSubscriptionTable } from "@umamin/db/schema/push-subscription";
import { sessionTable, userTable } from "@umamin/db/schema/user";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { sweepExpiredSessions } from "../src/server-lib/cron";
import type { Db } from "../src/server-lib/db";
import {
  __clearSessionCache,
  createSession,
  generateSessionToken,
  invalidateSession,
  invalidateUserSessions,
  validateSessionToken,
} from "../src/server-lib/session";
import { makeTestDb } from "./helpers/db";
import { seedPushDevices } from "./helpers/push-devices";

// A native device cascades away with the session that registered it. Every way
// a session ends must then turn push off for a user left with no device, the
// rule in server-lib/push-devices.ts.

async function user(db: Db, id: string) {
  await db.insert(userTable).values({
    id,
    username: `u_${id}`,
    pushPrefs: ALL_PUSH_CATEGORIES,
  });
}

async function phone(db: Db, userId: string, sessionId: string) {
  await seedPushDevices(db, {
    userId,
    sessionId,
    token: `ExponentPushToken[${userId}]`,
    platform: "android",
  });
}

async function browser(db: Db, userId: string) {
  await db.insert(pushSubscriptionTable).values({
    userId,
    endpoint: `https://push.example/${userId}`,
    p256dh: "p",
    auth: "a",
  });
}

async function prefsOf(db: Db, id: string) {
  const [row] = await db
    .select({ pushPrefs: userTable.pushPrefs })
    .from(userTable)
    .where(eq(userTable.id, id));
  return row?.pushPrefs;
}

describe("push prefs when a session ends", () => {
  let db: Db;

  beforeEach(async () => {
    __clearSessionCache();
    db = await makeTestDb();
  });

  it("turns push off when a forced logout takes the user's only phone", async () => {
    await user(db, "a");
    const session = await createSession(db, generateSessionToken(), "a");
    await phone(db, "a", session.id);

    await invalidateUserSessions(db, "a");

    expect(await prefsOf(db, "a")).toBe(0);
  });

  it("keeps push on while a browser can still get it", async () => {
    await user(db, "a");
    const session = await createSession(db, generateSessionToken(), "a");
    await phone(db, "a", session.id);
    await browser(db, "a");

    await invalidateUserSessions(db, "a");

    expect(await prefsOf(db, "a")).toBe(ALL_PUSH_CATEGORIES);
  });

  it("turns push off when signing out one session removes the last phone", async () => {
    await user(db, "a");
    const session = await createSession(db, generateSessionToken(), "a");
    await phone(db, "a", session.id);

    await invalidateSession(db, session.id, "a");

    expect(await prefsOf(db, "a")).toBe(0);
  });

  it("turns push off when an expired session is rejected at sign-in", async () => {
    await user(db, "a");
    const token = generateSessionToken();
    const session = await createSession(db, token, "a");
    await phone(db, "a", session.id);
    await db
      .update(sessionTable)
      .set({ expiresAt: Date.now() - 1000 })
      .where(eq(sessionTable.id, session.id));

    expect((await validateSessionToken(db, token)).session).toBeNull();
    expect(await prefsOf(db, "a")).toBe(0);
  });

  it("checks only the users whose phones the sweep removed", async () => {
    // a: phone on an expired session. b: phone on a live session.
    // c: expired session with a phone, plus a browser.
    for (const id of ["a", "b", "c"]) await user(db, id);
    const expiredA = await createSession(db, generateSessionToken(), "a");
    const liveB = await createSession(db, generateSessionToken(), "b");
    const expiredC = await createSession(db, generateSessionToken(), "c");
    await phone(db, "a", expiredA.id);
    await phone(db, "b", liveB.id);
    await phone(db, "c", expiredC.id);
    await browser(db, "c");
    const now = Date.now();
    for (const id of [expiredA.id, expiredC.id]) {
      await db
        .update(sessionTable)
        .set({ expiresAt: now - 1000 })
        .where(eq(sessionTable.id, id));
    }

    const result = await sweepExpiredSessions(db, now);

    expect(result).toEqual({ deleted: 2, prefsChecked: 2 });
    expect(await prefsOf(db, "a")).toBe(0);
    expect(await prefsOf(db, "b")).toBe(ALL_PUSH_CATEGORIES);
    expect(await prefsOf(db, "c")).toBe(ALL_PUSH_CATEGORIES);
  });
});
