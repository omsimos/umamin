import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushSubscriptionTable } from "@umamin/db/schema/push-subscription";
import { userTable } from "@umamin/db/schema/user";
import { and, ne, type SQL, sql } from "drizzle-orm";
import type { Db } from "./db";

// A user may hold this many devices across push_subscription (browsers) and
// push_device (the native app) together. Registering past it drops the oldest.
export const PUSH_DEVICE_CAP = 20;

// user.pushPrefs stays non-zero only while the user has at least one device:
// a push_subscription row or a push_device row. "On with zero devices" is not
// a state we keep: there is nowhere to deliver, and the settings toggle reads
// pushPrefs to tell whether the server will push to this account at all. Every
// write that can remove a user's last device (unregister, a 404/410 or
// DeviceNotRegistered prune, a device moving to another account) puts this
// update in the same db.batch, so the device check and the write see the same
// rows and a concurrent register can't land between them and be left with
// prefs 0.
export function clearPushPrefsWithoutDevices(
  db: Pick<Db, "update">,
  // Picks the user row(s) to check. May correlate on userTable.id.
  which: SQL,
  // A browser that is about to leave the user in this same batch and so must
  // not count as remaining.
  leavingEndpoint?: string,
  // The same for a native device's token.
  leavingToken?: string,
) {
  const otherSubscription = leavingEndpoint
    ? sql`AND ${pushSubscriptionTable.endpoint} <> ${leavingEndpoint}`
    : sql``;
  const otherDevice = leavingToken
    ? sql`AND ${pushDeviceTable.token} <> ${leavingToken}`
    : sql``;
  return db
    .update(userTable)
    .set({ pushPrefs: 0 })
    .where(
      and(
        which,
        ne(userTable.pushPrefs, 0),
        sql`NOT EXISTS (SELECT 1 FROM ${pushSubscriptionTable} WHERE ${pushSubscriptionTable.userId} = ${userTable.id} ${otherSubscription})`,
        sql`NOT EXISTS (SELECT 1 FROM ${pushDeviceTable} WHERE ${pushDeviceTable.userId} = ${userTable.id} ${otherDevice})`,
      ),
    );
}

/**
 * Two deletes that keep a user's newest PUSH_DEVICE_CAP devices across both
 * tables. Run them in the register batch after the upsert. The second delete
 * recounts after the first, so the total ends at or under the cap.
 */
export function capPushDevices(db: Pick<Db, "delete">, userId: string) {
  const newest = sql`(
    SELECT id FROM (
      SELECT ${pushSubscriptionTable.id} AS id, ${pushSubscriptionTable.createdAt} AS created_at
        FROM ${pushSubscriptionTable} WHERE ${pushSubscriptionTable.userId} = ${userId}
      UNION ALL
      SELECT ${pushDeviceTable.id}, ${pushDeviceTable.createdAt}
        FROM ${pushDeviceTable} WHERE ${pushDeviceTable.userId} = ${userId}
    )
    ORDER BY created_at DESC, id DESC
    LIMIT ${PUSH_DEVICE_CAP}
  )`;
  return [
    db
      .delete(pushDeviceTable)
      .where(
        and(
          sql`${pushDeviceTable.userId} = ${userId}`,
          sql`${pushDeviceTable.id} NOT IN ${newest}`,
        ),
      ),
    db
      .delete(pushSubscriptionTable)
      .where(
        and(
          sql`${pushSubscriptionTable.userId} = ${userId}`,
          sql`${pushSubscriptionTable.id} NOT IN ${newest}`,
        ),
      ),
  ] as const;
}
