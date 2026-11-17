import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushTicketTable } from "@umamin/db/schema/push-ticket";
import { asc, inArray, lt, lte } from "drizzle-orm";
import type { Db } from "./db";
import type { AppEnv } from "./env";
import {
  EXPO_RECEIPTS_BATCH,
  type ExpoFailureReport,
  fetchExpoReceipts,
} from "./expo-push";
import { pruneExpoDevices } from "./notification-push";

// Expo push receipts, checked by the `*/5` cron. A push ticket only says Expo
// took the message. Whether APNs or FCM still know the device shows up in the
// receipt, which Expo has ready about 15 minutes after the send and keeps for
// about 24 hours. sendExpoPush saves each ok ticket to push_ticket; this reads
// the ones past 15 minutes, prunes the devices their receipts report as
// DeviceNotRegistered, and deletes the rows.

export const RECEIPT_DELAY_MS = 15 * 60 * 1000;
export const TICKET_RETENTION_MS = 24 * 60 * 60 * 1000;
// Three receipt requests a run. Turso bills each row read, and a ticket with
// no receipt yet is read again every run until it ages out, so the cap also
// bounds what a stuck backlog costs.
export const MAX_TICKETS_PER_RUN = 3 * EXPO_RECEIPTS_BATCH;

/** The oldest tickets past the receipt delay, on push_ticket_created_idx. */
export function dueTicketsQuery(
  db: Db,
  now: number,
  limit = MAX_TICKETS_PER_RUN,
) {
  return db
    .select({
      id: pushTicketTable.id,
      token: pushTicketTable.token,
      createdAt: pushTicketTable.createdAt,
    })
    .from(pushTicketTable)
    .where(lte(pushTicketTable.createdAt, new Date(now - RECEIPT_DELAY_MS)))
    .orderBy(asc(pushTicketTable.createdAt))
    .limit(limit);
}

/** Deletes tickets past retention, whose receipts Expo has dropped. */
export function staleTicketsDelete(db: Db, now: number) {
  return db
    .delete(pushTicketTable)
    .where(lt(pushTicketTable.createdAt, new Date(now - TICKET_RETENTION_MS)));
}

export type PushReceiptResult = {
  /** Tickets past the receipt delay that this run read. */
  due: number;
  /** Tickets whose receipt came back, now deleted. */
  settled: number;
  /** Devices deleted because a receipt said DeviceNotRegistered. */
  pruned: number;
  /** Tickets past retention, deleted without a receipt. */
  swept: number;
  /** A receipts request failed, and its tickets wait for the next run. */
  failed: boolean;
};

/**
 * Settles due push tickets against Expo's receipts. Costs one indexed read
 * when nothing is due. Expo failures are handed to `report` and leave the
 * tickets for the next run. Throws only when the database does, and then
 * nothing is deleted.
 */
export async function processPushReceipts(
  db: Db,
  env: Pick<AppEnv, "EXPO_ACCESS_TOKEN">,
  report: ExpoFailureReport,
  now = Date.now(),
): Promise<PushReceiptResult> {
  const due = await dueTicketsQuery(db, now);
  if (due.length === 0) {
    return { due: 0, settled: 0, pruned: 0, swept: 0, failed: false };
  }

  // Expo no longer has a receipt for these, so they're swept unasked.
  const staleBefore = new Date(now - TICKET_RETENTION_MS);
  const live = due.filter((t) => t.createdAt >= staleBefore);
  const { settled, dead, failed } =
    live.length > 0
      ? await fetchExpoReceipts(
          live.map((t) => t.id),
          env.EXPO_ACCESS_TOKEN,
          report,
        )
      : { settled: [], dead: [], failed: false };

  // The latest send each dead token's receipt answers for.
  const byId = new Map(live.map((t) => [t.id, t]));
  const sentAt = new Map<string, number>();
  for (const id of dead) {
    const ticket = byId.get(id);
    if (!ticket) continue;
    const at = ticket.createdAt.getTime();
    if (at > (sentAt.get(ticket.token) ?? 0)) sentAt.set(ticket.token, at);
  }

  // The app registers again on every launch, which moves created_at forward.
  // A device registered after the send is running, whatever the receipt says
  // about the install that got it, so only older rows are pruned.
  const deadDevices =
    sentAt.size > 0
      ? (
          await db
            .select({
              token: pushDeviceTable.token,
              userId: pushDeviceTable.userId,
              createdAt: pushDeviceTable.createdAt,
            })
            .from(pushDeviceTable)
            .where(inArray(pushDeviceTable.token, [...sentAt.keys()]))
        ).filter(
          (d) => d.createdAt.getTime() <= (sentAt.get(d.token) ?? -Infinity),
        )
      : [];

  const [sweep] = await db.batch([
    staleTicketsDelete(db, now),
    ...(deadDevices.length > 0
      ? pruneExpoDevices(
          db,
          deadDevices.map((d) => d.token),
          [...new Set(deadDevices.map((d) => d.userId))],
        )
      : []),
    ...(settled.length > 0
      ? [db.delete(pushTicketTable).where(inArray(pushTicketTable.id, settled))]
      : []),
  ]);

  return {
    due: due.length,
    settled: settled.length,
    pruned: deadDevices.length,
    swept: sweep.rowsAffected,
    failed,
  };
}
