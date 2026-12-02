import { notificationTable } from "@umamin/db/schema/notification";
import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { sessionTable, userTable } from "@umamin/db/schema/user";
import { eq, inArray, lt } from "drizzle-orm";
import { BACKLOG_ALERT, retryUnclassifiedContent } from "./content-retry";
import { type Db, getDb } from "./db";
import { drainDmPurge } from "./dm/lifecycle";
import type { AppEnv } from "./env";
import { recomputeHotFeed as recomputeHotFeedRanking } from "./feed-rank";
import { isModerationEnforced } from "./flags";
import { vapidFromEnv } from "./notification-push";
import { captureServerException } from "./posthog";
import { clearPushPrefsWithoutDevices } from "./push-devices";
import { processPushReceipts } from "./push-receipts";
import { sendStreakPushes, streakPushKindForHour } from "./streak-push";

// Scheduled-handler bodies. Kept as named functions so server.ts's scheduled()
// dispatch is declarative and each job is unit-testable in isolation.

// 0 3 * * * — expired sessions are otherwise pruned only lazily when their
// owner next makes a request, so abandoned sessions accumulate forever. A
// session lookup is a PK seek and stays cheap; the sweep exists to bound the
// table's size, because Turso bills per row scanned. session_expires_idx keeps
// the sweep itself a seek rather than a full scan of what it is pruning.
//
// A native app's push_device row cascades away with its session, so the users
// who had one on an expired session get the push-prefs check from
// push-devices.ts in the same batch. Only those users are checked: a check
// across the whole user table would scan it on every run.
export async function cleanupSessions(env: AppEnv): Promise<void> {
  const { deleted, prefsChecked } = await sweepExpiredSessions(getDb(env));
  console.log(
    `[cron] sessions cleanup: deleted ${deleted}, push prefs checked for ${prefsChecked} users`,
  );
}

export async function sweepExpiredSessions(db: Db, now = Date.now()) {
  const expired = lt(sessionTable.expiresAt, now);
  const withDevices = await db
    .selectDistinct({ userId: pushDeviceTable.userId })
    .from(pushDeviceTable)
    .innerJoin(sessionTable, eq(sessionTable.id, pushDeviceTable.sessionId))
    .where(expired);
  const userIds = withDevices.map((row) => row.userId);
  const [result] = await db.batch([
    db.delete(sessionTable).where(expired),
    ...chunk(userIds, PREFS_CHECK_CHUNK).map((ids) =>
      clearPushPrefsWithoutDevices(db, inArray(userTable.id, ids)),
    ),
  ]);
  return { deleted: result.rowsAffected ?? 0, prefsChecked: userIds.length };
}

// Keeps each IN list well under SQLite's bound-parameter limit.
const PREFS_CHECK_CHUNK = 500;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
}

const NOTIFICATION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

// 0 4 * * * — caps the notification table's size so per-user badge/list scans
// stay bounded; stale aggregates (incl. retracted likes/follows) age out here.
// updatedAt is a timestamp-mode column — compare a Date (unlike the session
// cron's raw-integer expiresAt).
export async function cleanupNotifications(env: AppEnv): Promise<void> {
  const result = await getDb(env)
    .delete(notificationTable)
    .where(
      lt(
        notificationTable.updatedAt,
        new Date(Date.now() - NOTIFICATION_RETENTION_MS),
      ),
    );
  console.log(
    `[cron] notifications cleanup: deleted ${result.rowsAffected ?? 0}`,
  );
}

// */5 * * * * — recompute the hot-feed ranking: one bounded Turso query → one KV
// id-list write, replacing the Redis zset (see server-lib/feed-rank.ts).
export async function recomputeHotFeed(env: AppEnv): Promise<void> {
  await recomputeHotFeedRanking(
    getDb(env),
    env.KV,
    await isModerationEnforced(env),
  );
}

// */5 * * * * — re-classify recent rows a write left unclassified (see
// server-lib/content-retry.ts).
export async function retryUnclassified(
  env: AppEnv,
  defer?: (promise: Promise<unknown>) => void,
): Promise<void> {
  const { attempted, classified, backlog } = await retryUnclassifiedContent(
    getDb(env),
    env,
    defer,
  );
  if (attempted > 0 || backlog > 0) {
    console.log(
      `[cron] moderation retry: classified ${classified}/${attempted}, backlog ${backlog}`,
    );
  }
  // Unclassified content reads as clean, so a growing backlog is content
  // escaping its label.
  if (backlog >= BACKLOG_ALERT) {
    captureServerException(
      env,
      defer,
      new Error("unclassified content backlog"),
      { properties: { backlog } },
    );
  }
}

// */5 * * * * — wipes the Durable Object storage of conversations whose
// participant deleted their account (queued in the delete transaction).
export async function purgeDeletedDms(env: AppEnv): Promise<void> {
  const purged = await drainDmPurge(env);
  if (purged > 0) console.log(`[cron] dm purge: wiped ${purged} rooms`);
}

// */5 * * * * — settles Expo push tickets against their receipts and prunes
// the native devices a receipt reports as gone (see server-lib/push-receipts.ts).
// One indexed read when nothing is due.
export async function checkPushReceipts(
  env: AppEnv,
  defer?: (promise: Promise<unknown>) => void,
): Promise<void> {
  const { due, settled, pruned, swept, failed } = await processPushReceipts(
    getDb(env),
    env,
    (err, push, devices) => {
      captureServerException(env, defer, err, {
        properties: { push, devices, stage: "receipt" },
      });
    },
  );
  if (due > 0) {
    console.log(
      `[cron] push receipts: ${settled}/${due} settled, ${pruned} devices pruned, ${swept} swept${failed ? " (request failed)" : ""}`,
    );
  }
}

// 0 1,12 * * * — streak reminders at 09:00 and 20:00 Manila (see
// server-lib/streak-push.ts). The hour picks which one.
export async function sendStreakReminders(
  env: AppEnv,
  scheduledTime: number,
  defer?: (promise: Promise<unknown>) => void,
): Promise<void> {
  const kind = streakPushKindForHour(new Date(scheduledTime).getUTCHours());
  if (!kind) return;
  // Without VAPID keys only the browsers are skipped. Native devices go
  // through Expo, which needs no key of ours until enhanced security is on.
  const vapid = vapidFromEnv(env);

  const {
    users,
    devices,
    native,
    capped,
    deadlineHit,
    failures,
    firstFailure,
  } = await sendStreakPushes(getDb(env), { vapid, env }, kind, scheduledTime);
  console.log(
    `[cron] streak ${kind} push: ${users} users, ${devices} devices (${native} native), ${failures} failed${capped ? " (capped)" : ""}${deadlineHit ? " (deadline)" : ""}`,
  );
  // One report per run, not per device: a VAPID or Expo credential problem
  // fails every send.
  if (failures > 0) {
    captureServerException(env, defer, firstFailure, {
      properties: { push: "streak reminder failed", kind, failures },
    });
  }
  if (capped) {
    captureServerException(env, defer, new Error("streak push capped"), {
      properties: { kind, devices },
    });
  }
  if (deadlineHit) {
    captureServerException(env, defer, new Error("streak push deadline"), {
      properties: { kind, devices },
    });
  }
}
