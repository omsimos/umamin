import { InvalidSubscriptionError, WebPushError } from "@mmmike/web-push/send";
import type { NotificationType } from "@umamin/db/schema/notification";
import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushSubscriptionTable } from "@umamin/db/schema/push-subscription";
import { userTable } from "@umamin/db/schema/user";
import { and, eq, inArray } from "drizzle-orm";
import { PUSH_CATEGORY } from "../lib/push-prefs";
import type { Db } from "./db";
import type { AppEnv } from "./env";
import { expoPushMessage, sendExpoPush } from "./expo-push";
import { captureServerException } from "./posthog";
import { sendPush } from "./push";
import { clearPushPrefsWithoutDevices } from "./push-devices";

// Web Push fan-out for one in-app notification (ported from apps/www/lib/server/
// push.ts). The Node `web-push` dependency and its module-init VAPID setup are
// replaced by server-lib/push.ts (@mmmike/web-push, pure WebCrypto) with the
// VAPID keypair read PER CALL from `env` instead of process.env at module init.

type CopyEntry = {
  category: number;
  // `actor` is the resolved "username" (without @) or null. Anonymous types
  // (message/reply) ignore it entirely — they must never reveal a sender.
  title: (actor: string | null) => string;
  // Deep-link target. Defaults to /notifications; never "/" (start_url is
  // /feed and PwaRedirect bounces "/").
  url: (targetId: string, actor: string | null) => string;
  // When true, never resolve or render an actor (sender anonymity).
  anonymous?: true;
};

// TOTAL map over every NotificationType — `Record<NotificationType, …>` makes
// adding a type to the union without copy a COMPILE error (CI runs check-types),
// which is the enforcement the plan calls for. Copy is type-derived only; the
// builder never reads message/comment CONTENT (AES-at-rest, anonymous app).
export const PUSH_COPY: Record<NotificationType, CopyEntry> = {
  like: {
    category: PUSH_CATEGORY.social,
    title: (a) => (a ? `@${a} liked your post` : "Someone liked your post"),
    url: (id) => (id ? `/post/${id}` : "/notifications"),
  },
  comment: {
    category: PUSH_CATEGORY.social,
    title: (a) =>
      a ? `@${a} commented on your post` : "New comment on your post",
    url: (id) => (id ? `/post/${id}` : "/notifications"),
  },
  reply: {
    category: PUSH_CATEGORY.social,
    title: () => "You got a reply to your message",
    // A reply notifies the original (sent-message) author; deep-link to the
    // thread page. Matches notification-card.tsx's in-app deep-link.
    url: (id) => (id ? `/inbox/${id}` : "/inbox?tab=sent"),
    anonymous: true,
  },
  thread: {
    category: PUSH_CATEGORY.message,
    title: () => "New reply in an anonymous conversation",
    url: (id) => (id ? `/inbox/${id}` : "/inbox"),
    anonymous: true,
  },
  vote: {
    category: PUSH_CATEGORY.social,
    title: () => "New activity on your poll",
    url: (id) => (id ? `/post/${id}` : "/notifications"),
  },
  follow: {
    category: PUSH_CATEGORY.follow,
    title: (a) =>
      a ? `@${a} started following you` : "You have a new follower",
    url: (_id, a) => (a ? `/user/${a}` : "/notifications"),
  },
  message: {
    category: PUSH_CATEGORY.message,
    title: () => "You received an anonymous message",
    url: () => "/inbox",
    anonymous: true,
  },
  group_join: {
    category: PUSH_CATEGORY.group,
    title: (a) => (a ? `@${a} joined your group` : "New group member"),
    url: () => "/notifications",
  },
  group_invite: {
    category: PUSH_CATEGORY.group,
    title: (a) =>
      a ? `@${a} invited you to a group` : "You were invited to a group",
    url: () => "/notifications",
  },
  group_request: {
    category: PUSH_CATEGORY.group,
    title: (a) =>
      a ? `@${a} requested to join your group` : "New group join request",
    url: () => "/notifications",
  },
  group_accept: {
    category: PUSH_CATEGORY.group,
    title: () => "Your group request was accepted",
    url: () => "/notifications",
  },
  group_mention: {
    category: PUSH_CATEGORY.group,
    title: (a) =>
      a ? `@${a} mentioned you in a group` : "You were mentioned in a group",
    url: () => "/notifications",
  },
};

// Direct messages aren't notification rows (a bell row per message would be a
// Turso write per message), but they push through the same gate. They share
// the anonymous-message category: one "messages" switch covers both.
const DM_PUSH_COPY: CopyEntry = {
  category: PUSH_CATEGORY.message,
  title: (a) => (a ? `@${a} sent you a message` : "You have a new message"),
  url: (_id, a) => (a ? `/inbox/chats/${a}` : "/inbox?tab=chats"),
};

// Defensive fallback for any future/unmapped type (the Record above makes this
// unreachable while the map stays total — kept so a runtime surprise degrades
// gracefully instead of pushing an undefined title). Gated by master-on.
const GENERIC_COPY: CopyEntry = {
  category: PUSH_CATEGORY.social,
  title: () => "New activity on Umamin",
  url: () => "/notifications",
  anonymous: true,
};

export function vapidFromEnv(env: AppEnv) {
  const publicKey = env.VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: env.VAPID_SUBJECT ?? "mailto:support@umamin.link",
  };
}

type SendParams = {
  recipientId: string;
  type: NotificationType | "dm";
  targetId?: string;
  actorId?: string | null;
};

/**
 * Best-effort push fan-out for one in-app notification, to the recipient's
 * browsers (Web Push) and native app installs (Expo) together. Mirrors
 * notify()'s contract: never throws into its caller, never sends to the actor,
 * never puts message/comment content in the payload. Invoked off the
 * response's critical path via `defer` (ctx.waitUntil) in notify(). Without
 * VAPID keys only the browsers are skipped; native devices still get it.
 */
export async function sendPushForNotification(
  db: Db,
  env: AppEnv,
  { recipientId, type, targetId = "", actorId = null }: SendParams,
  // The request's waitUntil, so a failure report outlives the response.
  defer?: (promise: Promise<unknown>) => void,
): Promise<void> {
  const vapid = vapidFromEnv(env);

  const copy = type === "dm" ? DM_PUSH_COPY : (PUSH_COPY[type] ?? GENERIC_COPY);

  // All reads key off values already in hand, so they run together rather
  // than as chained Tokyo round trips per engagement event. The gates below
  // become post-filters: an opted-out recipient pays the extra parallel reads
  // (no extra wall-clock) so every opted-in one saves the hops.
  const [recipientRows, actorRows, subs, devices] = await Promise.all([
    // Preference gate (master + per-category bit; 0 = off). One bounded PK read.
    db
      .select({ pushPrefs: userTable.pushPrefs })
      .from(userTable)
      .where(eq(userTable.id, recipientId))
      .limit(1),
    // Resolve the actor's username only for types that show one. message/reply
    // stay anonymous: never read or reveal a sender.
    !copy.anonymous && actorId
      ? db
          .select({ username: userTable.username })
          .from(userTable)
          .where(eq(userTable.id, actorId))
          .limit(1)
      : Promise.resolve([]),
    // Bounded fan-out: a user's devices (index seek; 1-3 rows typically).
    // Browsers only matter when there is a VAPID key to sign with.
    vapid
      ? db
          .select({
            endpoint: pushSubscriptionTable.endpoint,
            p256dh: pushSubscriptionTable.p256dh,
            auth: pushSubscriptionTable.auth,
          })
          .from(pushSubscriptionTable)
          .where(eq(pushSubscriptionTable.userId, recipientId))
      : Promise.resolve([]),
    db
      .select({ token: pushDeviceTable.token })
      .from(pushDeviceTable)
      .where(eq(pushDeviceTable.userId, recipientId)),
  ]);

  const recipient = recipientRows[0];
  if (!recipient || (recipient.pushPrefs & copy.category) === 0) return;
  if (subs.length === 0 && devices.length === 0) return;

  const actor = actorRows[0]?.username ?? null;

  const payload = {
    title: copy.title(actor),
    url: copy.url(targetId, actor),
    // On-device collapse key ONLY — sw.js pairs it with renotify:true so a
    // repeat replaces what is displayed but still alerts. Deliberately not sent
    // as the RFC 8030 `topic` header: that collapses UNDELIVERED pushes at the
    // push service, and this key is not unique per push (follow/message carry an
    // empty targetId; like/comment titles name an actor), so a topic built from
    // it would silently drop notifications.
    tag: `${type}:${targetId}`,
  };

  const report: PushFailureReport = (err, push) => {
    captureServerException(env, defer, err, {
      properties: { push, type },
    });
  };

  await Promise.all([
    vapid && subs.length > 0
      ? deliverPush(db, recipientId, subs, payload, vapid, report)
      : undefined,
    devices.length > 0
      ? deliverNativePush(
          db,
          env,
          devices.map((d) => ({ userId: recipientId, token: d.token })),
          () => payload,
          report,
        )
      : undefined,
  ]);
}

export type PushPayload = { title: string; url: string; tag: string };
export type PushDevice = { endpoint: string; p256dh: string; auth: string };
export type NativePushDevice = { userId: string; token: string };

export type Vapid = NonNullable<ReturnType<typeof vapidFromEnv>>;

// A failure worth reporting: VAPID or Expo rejected our credentials, or an
// unknown throw. A native failure can cover several devices at once; a Web
// Push one is always a single device.
export type PushFailureReport = (
  err: unknown,
  push: "vapid rejected" | "expo rejected" | "send failed",
  devices?: number,
) => void;

// The library waits 30 s by default. The streak cron's workers each wait on
// their user's slowest device, and a request's waitUntil budget is 30 s, so
// one stalled push service must not hold a send that long.
const PUSH_SEND_TIMEOUT_MS = 5_000;

/**
 * Sends to native devices through Expo, which may span several users (the
 * streak cron sends a whole run at once). Prunes the tokens Expo reports as
 * DeviceNotRegistered in one batch, with push prefs for any owner left
 * without a device, like the Web Push prune. Never throws.
 */
export async function deliverNativePush(
  db: Db,
  env: Pick<AppEnv, "EXPO_ACCESS_TOKEN">,
  devices: NativePushDevice[],
  payloadFor: (device: NativePushDevice) => PushPayload,
  report: PushFailureReport,
): Promise<void> {
  const dead = new Set(
    await sendExpoPush(
      db,
      devices.map((device) =>
        expoPushMessage(device.token, payloadFor(device)),
      ),
      env.EXPO_ACCESS_TOKEN,
      report,
    ),
  );
  if (dead.size === 0) return;

  const owners = [
    ...new Set(devices.filter((d) => dead.has(d.token)).map((d) => d.userId)),
  ];
  try {
    await db.batch(pruneExpoDevices(db, [...dead], owners));
  } catch (err) {
    console.error("expo push prune failed", err);
    report(err, "send failed", dead.size);
  }
}

/**
 * Statements for one db.batch that delete native devices Expo reported as
 * DeviceNotRegistered, in a ticket or a receipt, and clear push prefs for any
 * owner left without a device. Scoped to the owners the caller looked up, like
 * the Web Push prune, so a token that moved accounts in between is kept.
 */
export function pruneExpoDevices(db: Db, tokens: string[], owners: string[]) {
  return [
    db
      .delete(pushDeviceTable)
      .where(
        and(
          inArray(pushDeviceTable.token, tokens),
          inArray(pushDeviceTable.userId, owners),
        ),
      ),
    clearPushPrefsWithoutDevices(db, inArray(userTable.id, owners)),
  ] as const;
}

/**
 * Sends one payload to a user's devices. Prunes dead subscriptions (and push
 * prefs with them when it was the last device) and hands VAPID
 * misconfiguration and unknown failures to `report`.
 */
export async function deliverPush(
  db: Db,
  recipientId: string,
  subs: PushDevice[],
  payload: PushPayload,
  vapid: Vapid,
  report: PushFailureReport,
): Promise<void> {
  const prune = (endpoint: string) =>
    db.batch([
      db
        .delete(pushSubscriptionTable)
        .where(
          and(
            eq(pushSubscriptionTable.endpoint, endpoint),
            eq(pushSubscriptionTable.userId, recipientId),
          ),
        ),
      clearPushPrefsWithoutDevices(db, eq(userTable.id, recipientId)),
    ]);

  await Promise.all(
    subs.map(async (sub) => {
      try {
        const result = await sendPush(sub, payload, vapid, {
          ttl: 3600,
          timeoutMs: PUSH_SEND_TIMEOUT_MS,
        });
        // 404/410 = the subscription is dead/expired — prune it (scoped to this
        // recipient).
        if (!result.ok && result.expired) {
          await prune(sub.endpoint);
        }
      } catch (err) {
        if (err instanceof InvalidSubscriptionError) {
          // The stored keys can never encrypt a payload, so this row is as
          // dead as a 404. Not reported: it is bad input, not a fault.
          await prune(sub.endpoint);
          return;
        }
        // Other failures (disallowed endpoint / push-service error) are
        // best-effort: log and move on.
        // toJSON() is the lib's log-safe shape:
        // statusCode/retryAfterMs separate rate-limiting (429) from
        // misconfiguration (401/403 = VAPID rejected), with the endpoint — a
        // capability URL — truncated rather than logged whole.
        // Only misconfiguration and unknown throws are reported: 429/5xx is
        // push-service weather, not something to triage.
        if (err instanceof WebPushError) {
          console.error("web-push send rejected", err.toJSON());
          if (err.statusCode === 401 || err.statusCode === 403) {
            report(err, "vapid rejected");
          }
        } else {
          console.error("web-push send failed", err);
          report(err, "send failed");
        }
      }
    }),
  );
}
