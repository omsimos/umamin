import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushSubscriptionTable } from "@umamin/db/schema/push-subscription";
import { userTable } from "@umamin/db/schema/user";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { toStreakDay, toStreakMonth } from "../lib/streak";
import type { Db } from "./db";
import { retryTransientRead } from "./db-retry";
import type { AppEnv } from "./env";
import {
  deliverNativePush,
  deliverPush,
  type NativePushDevice,
  type PushDevice,
  type PushFailureReport,
  type PushPayload,
  type Vapid,
} from "./notification-push";
import { hasRestoreLeft } from "./streak";

// Daily streak pushes, run by the "0 1,12 * * *" cron (09:00 and 20:00
// Manila). "ending" goes to streaks that end at midnight unless the user saves
// today; "restore" goes the morning after one missed day, while the user
// still has a restore this month.
export type StreakPushKind = "ending" | "restore";

// Paid Workers get 10,000 subrequests per invocation. A browser costs at most
// two: the send, and a prune batch when the endpoint is dead. Native devices
// go to Expo 100 per request with one prune batch per run. Failure reports
// are batched into one per run, so 4,000 devices stay under the limit with
// room to spare.
export const MAX_DEVICES_PER_RUN = 4000;
// Workers keep six outgoing connections open at a time and queue the rest.
// A queued send's 5 s timeout already runs while it waits, so a wider pool
// would only turn queueing into timeouts. Six users, each with a device or
// two, keeps the connections busy without that.
const SEND_CONCURRENCY = 6;
// A cron invocation gets 15 minutes of wall time. A run killed at the limit
// never logs or reports, so stop starting sends well before it.
export const SEND_DEADLINE_MS = 10 * 60 * 1000;

export function streakPushKindForHour(utcHour: number): StreakPushKind | null {
  if (utcHour === 12) return "ending";
  if (utcHour === 1) return "restore";
  return null;
}

export function streakPushTitle(kind: StreakPushKind, streak: number) {
  return kind === "ending"
    ? `Your ${streak}-day streak ends at midnight`
    : `Your ${streak}-day streak ended. Restore it today`;
}

function dueUsers(kind: StreakPushKind, today: number, month: number) {
  return and(
    eq(userTable.streakDay, kind === "ending" ? today - 1 : today - 2),
    // The WHERE of user_streak_day_idx, repeated so SQLite uses it.
    sql`${userTable.streak} >= 2 AND ${userTable.pushPrefs} <> 0`,
    eq(userTable.streakPushOff, false),
    isNull(userTable.bannedAt),
    kind === "restore" ? hasRestoreLeft(month) : undefined,
  );
}

// User ids are random, so starting the order at a random pivot and wrapping
// around means a capped run skips different users each day instead of the
// same ones every time.
const pivotOrder = (pivot: string) =>
  [sql`${userTable.id} < ${pivot}`, asc(userTable.id)] as const;

/** Browsers of users due a streak push today, one row per device, grouped
 *  by user in pivot order. */
export function streakPushQuery(
  db: Db,
  kind: StreakPushKind,
  today: number,
  month: number,
  pivot: string,
  limit: number,
) {
  return db
    .select({
      userId: userTable.id,
      streak: userTable.streak,
      endpoint: pushSubscriptionTable.endpoint,
      p256dh: pushSubscriptionTable.p256dh,
      auth: pushSubscriptionTable.auth,
    })
    .from(userTable)
    .innerJoin(
      pushSubscriptionTable,
      eq(pushSubscriptionTable.userId, userTable.id),
    )
    .where(dueUsers(kind, today, month))
    .orderBy(...pivotOrder(pivot))
    .limit(limit);
}

/** The same users' native app installs, in the same order. */
export function streakNativePushQuery(
  db: Db,
  kind: StreakPushKind,
  today: number,
  month: number,
  pivot: string,
  limit: number,
) {
  return db
    .select({
      userId: userTable.id,
      streak: userTable.streak,
      token: pushDeviceTable.token,
    })
    .from(userTable)
    .innerJoin(pushDeviceTable, eq(pushDeviceTable.userId, userTable.id))
    .where(dueUsers(kind, today, month))
    .orderBy(...pivotOrder(pivot))
    .limit(limit);
}

export type StreakPushResult = {
  users: number;
  /** Browsers and native devices together. */
  devices: number;
  native: number;
  capped: boolean;
  // Stopped at the deadline; users and devices count only what was sent.
  deadlineHit: boolean;
  failures: number;
  firstFailure: unknown;
};

type DeviceRow = { userId: string; streak: number } & (
  | ({ kind: "web" } & PushDevice)
  | { kind: "native"; token: string }
);

export async function sendStreakPushes(
  db: Db,
  // Browsers are skipped without a VAPID key; native devices need none.
  channels: { vapid: Vapid | null; env?: Pick<AppEnv, "EXPO_ACCESS_TOKEN"> },
  kind: StreakPushKind,
  now = Date.now(),
  pivot = nanoid(),
  maxDevices = MAX_DEVICES_PER_RUN,
  deadlineMs = SEND_DEADLINE_MS,
): Promise<StreakPushResult> {
  const deadline = Date.now() + deadlineMs;
  const today = toStreakDay(now);
  const month = toStreakMonth(now);

  // Each query stops at the cap on its own, so the merged list holds the
  // first maxDevices + 1 rows of both tables in pivot order.
  const [webRows, nativeRows] = await Promise.all([
    channels.vapid
      ? retryTransientRead(() =>
          streakPushQuery(db, kind, today, month, pivot, maxDevices + 1),
        )
      : Promise.resolve([]),
    retryTransientRead(() =>
      streakNativePushQuery(db, kind, today, month, pivot, maxDevices + 1),
    ),
  ]);

  const orderKey = (userId: string) => `${userId < pivot ? 1 : 0}${userId}`;
  const rows: DeviceRow[] = [
    ...webRows.map((r) => ({ ...r, kind: "web" as const })),
    ...nativeRows.map((r) => ({ ...r, kind: "native" as const })),
  ].sort((a, b) => {
    const ka = orderKey(a.userId);
    const kb = orderKey(b.userId);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  // Cut at a whole user so nobody gets the push on only some devices: past
  // the cap, drop every row of the last user that made it in.
  const capped = rows.length > maxDevices;
  let kept = rows.slice(0, maxDevices);
  if (capped) {
    const boundary = rows[maxDevices]?.userId;
    kept = kept.filter((row) => row.userId !== boundary);
  }

  const streakOf = new Map<string, number>();
  const subsByUser = new Map<string, PushDevice[]>();
  const nativeDevices: NativePushDevice[] = [];
  for (const row of kept) {
    streakOf.set(row.userId, row.streak);
    if (row.kind === "native") {
      nativeDevices.push({ userId: row.userId, token: row.token });
      continue;
    }
    const subs = subsByUser.get(row.userId) ?? [];
    subs.push({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth });
    subsByUser.set(row.userId, subs);
  }

  let failures = 0;
  let firstFailure: unknown = null;
  const report: PushFailureReport = (err, _push, devices = 1) => {
    failures += devices;
    firstFailure ??= err;
  };

  const payloadFor = (userId: string): PushPayload => ({
    title: streakPushTitle(kind, streakOf.get(userId) ?? 0),
    url: "/notes",
    // One per user per day per kind on the device.
    tag: `streak-${kind}:${today}`,
  });

  // Native devices go to Expo in a few batched requests, so they all go out
  // at once. Browsers are one send each, through the deadline-bound pool.
  const sentUsers = new Set(nativeDevices.map((d) => d.userId));
  let sentBrowsers = 0;
  let deadlineHit = false;

  const vapid = channels.vapid;
  const webSends = async () => {
    if (!vapid) return;
    const users = [...subsByUser.entries()];
    let next = 0;
    // A pool rather than fixed batches, so one slow send holds only its worker.
    await Promise.all(
      Array.from(
        { length: Math.min(SEND_CONCURRENCY, users.length) },
        async () => {
          while (next < users.length) {
            if (Date.now() >= deadline) {
              deadlineHit = true;
              return;
            }
            const [userId, subs] = users[next++];
            sentUsers.add(userId);
            sentBrowsers += subs.length;
            await deliverPush(
              db,
              userId,
              subs,
              payloadFor(userId),
              vapid,
              report,
            ).catch((err: unknown) => report(err, "send failed"));
          }
        },
      ),
    );
  };

  await Promise.all([
    webSends(),
    nativeDevices.length > 0
      ? deliverNativePush(
          db,
          channels.env ?? {},
          nativeDevices,
          (device) => payloadFor(device.userId),
          report,
        )
      : undefined,
  ]);

  return {
    users: sentUsers.size,
    devices: sentBrowsers + nativeDevices.length,
    native: nativeDevices.length,
    capped,
    deadlineHit,
    failures,
    firstFailure,
  };
}
