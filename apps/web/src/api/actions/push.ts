import { urlBase64ToUint8Array } from "@mmmike/web-push/vapid";
import { isExpoPushToken, PUSH_DEVICE_PLATFORMS } from "@umamin/contracts/push";
import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushSubscriptionTable } from "@umamin/db/schema/push-subscription";
import { userTable } from "@umamin/db/schema/user";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { ALL_PUSH_CATEGORIES } from "../../lib/push-prefs";
import { action } from "../../server-lib/action";
import { USER_NOT_FOUND_ERROR } from "../../server-lib/errors";
import { pushEndpointSchema } from "../../server-lib/push";
import {
  capPushDevices,
  clearPushPrefsWithoutDevices,
} from "../../server-lib/push-devices";
import { ctxDb } from "./_shared";

function decodesTo(value: string, ok: (bytes: Uint8Array) => boolean) {
  try {
    return ok(urlBase64ToUint8Array(value));
  } catch {
    return false;
  }
}

const registerSchema = z.object({
  endpoint: pushEndpointSchema,
  // The same checks the push library makes before it sends: an uncompressed
  // P-256 point and a secret of at least 16 bytes.
  p256dh: z
    .string()
    .max(255)
    .refine(
      (v) => decodesTo(v, (b) => b.length === 65 && b[0] === 0x04),
      "Invalid push key",
    ),
  auth: z
    .string()
    .max(255)
    .refine((v) => decodesTo(v, (b) => b.length >= 16), "Invalid push key"),
});

export const registerPushSubscriptionHandler = action(
  {
    schema: registerSchema,
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `push:${user.id}` },
  },
  async ({ endpoint, p256dh, auth }, { user, c }) => {
    const db = ctxDb(c);
    await db.batch([
      // A browser shared between accounts moves its row to whoever registers
      // last, and that may have been the previous account's only device. This
      // runs before the upsert, while the row still names the previous owner.
      clearPushPrefsWithoutDevices(
        db,
        sql`${userTable.id} = (SELECT ${pushSubscriptionTable.userId} FROM ${pushSubscriptionTable} WHERE ${pushSubscriptionTable.endpoint} = ${endpoint}) AND ${ne(userTable.id, user.id)}`,
        endpoint,
      ),
      db
        .insert(pushSubscriptionTable)
        .values({ userId: user.id, endpoint, p256dh, auth })
        .onConflictDoUpdate({
          target: pushSubscriptionTable.endpoint,
          set: { userId: user.id, p256dh, auth, failureCount: 0 },
        }),
      ...capPushDevices(db, user.id),
      db
        .update(userTable)
        .set({ pushPrefs: ALL_PUSH_CATEGORIES })
        .where(eq(userTable.id, user.id)),
    ]);

    return { pushPrefs: ALL_PUSH_CATEGORIES };
  },
);

const unregisterSchema = z.object({ endpoint: pushEndpointSchema });

export const unregisterPushSubscriptionHandler = action(
  {
    schema: unregisterSchema,
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `push:${user.id}` },
  },
  async ({ endpoint }, { user, c }) => {
    const db = ctxDb(c);
    const [, , prefsRows] = await db.batch([
      db
        .delete(pushSubscriptionTable)
        .where(
          and(
            eq(pushSubscriptionTable.endpoint, endpoint),
            eq(pushSubscriptionTable.userId, user.id),
          ),
        ),
      clearPushPrefsWithoutDevices(db, eq(userTable.id, user.id)),
      db
        .select({ pushPrefs: userTable.pushPrefs })
        .from(userTable)
        .where(eq(userTable.id, user.id))
        .limit(1),
    ]);

    return { pushPrefs: prefsRows[0]?.pushPrefs ?? 0 };
  },
);

const expoTokenSchema = z
  .string()
  .refine(isExpoPushToken, "Invalid push token");

// The native app's counterpart of registerPushSubscriptionAction. The app
// calls it on every launch that has push permission, so it is idempotent.
export const registerPushDeviceHandler = action(
  {
    schema: z.object({
      token: expoTokenSchema,
      platform: z.enum(PUSH_DEVICE_PLATFORMS),
    }),
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `push:${user.id}` },
  },
  async ({ token, platform }, { user, session, c }) => {
    const db = ctxDb(c);
    await db.batch([
      // A phone signed in to another account moves its token here, and that
      // may have been the previous account's only device. Runs before the
      // upsert, while the row still names the previous owner.
      clearPushPrefsWithoutDevices(
        db,
        sql`${userTable.id} = (SELECT ${pushDeviceTable.userId} FROM ${pushDeviceTable} WHERE ${pushDeviceTable.token} = ${token}) AND ${ne(userTable.id, user.id)}`,
        undefined,
        token,
      ),
      db
        .insert(pushDeviceTable)
        .values({ userId: user.id, sessionId: session.id, token, platform })
        .onConflictDoUpdate({
          target: pushDeviceTable.token,
          // Each launch re-registers, so the cap below sees a phone in use as
          // new and drops the devices that stopped checking in.
          set: {
            userId: user.id,
            sessionId: session.id,
            platform,
            createdAt: sql`(unixepoch())`,
          },
        }),
      ...capPushDevices(db, user.id),
      db
        .update(userTable)
        .set({ pushPrefs: ALL_PUSH_CATEGORIES })
        .where(eq(userTable.id, user.id)),
    ]);

    return { pushPrefs: ALL_PUSH_CATEGORIES };
  },
);

export const unregisterPushDeviceHandler = action(
  {
    schema: z.object({ token: expoTokenSchema }),
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `push:${user.id}` },
  },
  async ({ token }, { user, c }) => {
    const db = ctxDb(c);
    const [, , prefsRows] = await db.batch([
      db
        .delete(pushDeviceTable)
        .where(
          and(
            eq(pushDeviceTable.token, token),
            eq(pushDeviceTable.userId, user.id),
          ),
        ),
      clearPushPrefsWithoutDevices(db, eq(userTable.id, user.id)),
      db
        .select({ pushPrefs: userTable.pushPrefs })
        .from(userTable)
        .where(eq(userTable.id, user.id))
        .limit(1),
    ]);

    return { pushPrefs: prefsRows[0]?.pushPrefs ?? 0 };
  },
);

// Streak reminders are opted out on their own column, so the choice survives
// push turning off with the last device. Sets the value the switch shows
// rather than flipping it, so a stale tab can't do the opposite.
export const setStreakPushHandler = action(
  {
    schema: z.object({ enabled: z.boolean() }),
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `push:${user.id}` },
  },
  async ({ enabled }, { user, c }) => {
    const [row] = await ctxDb(c)
      .update(userTable)
      .set({ streakPushOff: !enabled })
      .where(eq(userTable.id, user.id))
      .returning({ streakPushOff: userTable.streakPushOff });

    if (!row) return { error: USER_NOT_FOUND_ERROR };
    return { streakPushOff: row.streakPushOff };
  },
);
