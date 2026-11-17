import type { NativePushData } from "@umamin/contracts/push";
import { pushTicketTable } from "@umamin/db/schema/push-ticket";
import type { Db } from "./db";

// Native push for the Expo app, through Expo's push service, which forwards
// to APNs and FCM. Messages carry the same type-derived copy as Web Push and
// never any message or comment content.

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
// Expo rejects a request with more than 100 messages.
export const EXPO_PUSH_BATCH = 100;
// Or one asking for more than 1,000 receipts.
export const EXPO_RECEIPTS_BATCH = 1000;
// A send is best effort and runs in waitUntil or a cron, so a slow Expo must
// not hold the isolate.
const EXPO_PUSH_TIMEOUT_MS = 5_000;
// Same retention as the Web Push TTL in server-lib/push.ts.
const EXPO_PUSH_TTL_SECONDS = 3600;
// Rows per ticket insert, well under SQLite's bound-parameter limit.
const TICKET_INSERT_CHUNK = 300;

export type ExpoPushMessage = {
  to: string;
  title: string;
  body?: string;
  data: NativePushData;
  sound: "default";
  ttl: number;
  priority: "high";
};

export function expoPushMessage(
  token: string,
  payload: { title: string; body?: string; url: string; tag: string },
): ExpoPushMessage {
  return {
    to: token,
    title: payload.title,
    ...(payload.body ? { body: payload.body } : {}),
    data: { url: payload.url, tag: payload.tag },
    sound: "default",
    ttl: EXPO_PUSH_TTL_SECONDS,
    // Android delivers "normal" late while the phone dozes.
    priority: "high",
  };
}

/** Never carries a token: Expo's own error messages include it, and a token
 *  is a bearer capability for that user's pushes. */
export class ExpoPushError extends Error {
  readonly status: number | null;
  readonly code: string | null;
  constructor(message: string, status: number | null, code: string | null) {
    super(message);
    this.name = "ExpoPushError";
    this.status = status;
    this.code = code;
  }
}

// "expo rejected" is our configuration (a bad or missing access token, push
// credentials Expo can't use). "send failed" is a fault we didn't expect.
// Rate limits and 5xx are push-service weather and are only logged, the same
// split notification-push.ts makes for Web Push. One call can stand for
// several devices (a whole batch, or every ticket with the same error), and
// `devices` says how many.
export type ExpoFailureReport = (
  err: unknown,
  push: "expo rejected" | "send failed",
  devices: number,
) => void;

// A push ticket and a push receipt share this shape.
type Outcome = {
  status?: string;
  id?: unknown;
  details?: { error?: string };
};

// Ticket and receipt errors that mean our setup is wrong, not that one device
// is gone.
const MISCONFIGURED = new Set([
  "InvalidCredentials",
  "MismatchSenderId",
  "MessageTooBig",
]);

/**
 * Sends the messages in batches of 100 and returns the tokens Expo reports as
 * `DeviceNotRegistered` in a ticket, for the caller to prune. Never throws.
 *
 * Expo can also report a dead device later, in a push receipt. Each ticket
 * that came back ok is saved to push_ticket with its token, and the
 * five-minute cron fetches the receipts (server-lib/push-receipts.ts). Saving them is
 * best effort: a failed write is logged and the send still counts.
 */
export async function sendExpoPush(
  db: Db,
  messages: ExpoPushMessage[],
  accessToken: string | undefined,
  report: ExpoFailureReport,
): Promise<string[]> {
  const dead: string[] = [];
  const tickets: { id: string; token: string }[] = [];
  for (let i = 0; i < messages.length; i += EXPO_PUSH_BATCH) {
    const batch = messages.slice(i, i + EXPO_PUSH_BATCH);
    const result = await sendBatch(batch, accessToken, report);
    dead.push(...result.dead);
    tickets.push(...result.tickets);
  }
  await recordTickets(db, tickets);
  return dead;
}

async function recordTickets(
  db: Db,
  tickets: { id: string; token: string }[],
): Promise<void> {
  if (tickets.length === 0) return;
  try {
    const inserts = [];
    for (let i = 0; i < tickets.length; i += TICKET_INSERT_CHUNK) {
      inserts.push(
        db
          .insert(pushTicketTable)
          .values(tickets.slice(i, i + TICKET_INSERT_CHUNK))
          .onConflictDoNothing(),
      );
    }
    const [first, ...rest] = inserts;
    if (first) await db.batch([first, ...rest]);
  } catch (err) {
    // Only the receipt check misses these devices; the push itself went out.
    console.error("expo push ticket record failed", err);
  }
}

/**
 * POSTs to Expo and sorts out request-level failures, which it reports and
 * answers with null. Never throws.
 */
async function postToExpo(
  url: string,
  payload: unknown,
  accessToken: string | undefined,
  report: ExpoFailureReport,
  devices: number,
  what: "push" | "receipts",
): Promise<{ status: number; data: unknown } | null> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(EXPO_PUSH_TIMEOUT_MS),
    });
  } catch (err) {
    console.error(`expo ${what} request failed`, err);
    report(err, "send failed", devices);
    return null;
  }

  type Body = { data?: unknown; errors?: { code?: string }[] };
  let body: Body | null;
  try {
    body = (await res.json()) as Body | null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const code = body?.errors?.[0]?.code ?? null;
    const err = new ExpoPushError(
      `Expo ${what} request failed with ${res.status}`,
      res.status,
      code,
    );
    console.error(`expo ${what} rejected`, { status: res.status, code });
    if (res.status === 401 || res.status === 403) {
      report(err, "expo rejected", devices);
    } else if (res.status !== 429 && res.status < 500) {
      report(err, "send failed", devices);
    }
    return null;
  }

  return { status: res.status, data: body?.data };
}

// Counts a ticket or receipt error. DeviceNotRegistered is the caller's to
// prune and isn't counted.
function countError(outcome: Outcome, codes: Map<string, number>): boolean {
  const code = outcome.details?.error ?? "unknown";
  if (code === "DeviceNotRegistered") return true;
  codes.set(code, (codes.get(code) ?? 0) + 1);
  return false;
}

// One report per code per request: a bad credential fails every message.
function reportErrors(
  codes: Map<string, number>,
  status: number,
  report: ExpoFailureReport,
  stage: "ticket" | "receipt",
) {
  for (const [code, devices] of codes) {
    console.error(`expo push ${stage} error`, { code, devices });
    if (code === "MessageRateExceeded") continue;
    report(
      new ExpoPushError(`Expo push ${stage} error: ${code}`, status, code),
      MISCONFIGURED.has(code) ? "expo rejected" : "send failed",
      devices,
    );
  }
}

async function sendBatch(
  batch: ExpoPushMessage[],
  accessToken: string | undefined,
  report: ExpoFailureReport,
): Promise<{ dead: string[]; tickets: { id: string; token: string }[] }> {
  const none = { dead: [], tickets: [] };
  const res = await postToExpo(
    EXPO_PUSH_URL,
    batch,
    accessToken,
    report,
    batch.length,
    "push",
  );
  if (!res) return none;

  // Tickets come back in the order the messages went out.
  const tickets = Array.isArray(res.data) ? (res.data as Outcome[]) : null;
  if (!tickets || tickets.length !== batch.length) {
    report(
      new ExpoPushError("Expo push returned no tickets", res.status, null),
      "send failed",
      batch.length,
    );
    return none;
  }

  const dead: string[] = [];
  const pending: { id: string; token: string }[] = [];
  const failedCodes = new Map<string, number>();
  tickets.forEach((ticket, index) => {
    const token = batch[index]?.to;
    if (!token) return;
    if (ticket?.status === "ok") {
      if (typeof ticket.id === "string" && ticket.id) {
        pending.push({ id: ticket.id, token });
      }
      return;
    }
    if (ticket?.status === "error" && countError(ticket, failedCodes)) {
      dead.push(token);
    }
  });

  reportErrors(failedCodes, res.status, report, "ticket");
  return { dead, tickets: pending };
}

export type ExpoReceiptCheck = {
  /** Ticket ids Expo had a receipt for, whatever it said. */
  settled: string[];
  /** The settled ids whose receipt says DeviceNotRegistered. */
  dead: string[];
  /** A request failed. Its ids, and any after it, are in neither list. */
  failed: boolean;
};

/**
 * Fetches the receipts for these ticket ids, 1,000 per request. An id with
 * no receipt yet is left out of `settled`, for a later run to ask again.
 * Reports receipt errors the way ticket errors are reported and stops at the
 * first failed request. Never throws.
 */
export async function fetchExpoReceipts(
  ids: string[],
  accessToken: string | undefined,
  report: ExpoFailureReport,
): Promise<ExpoReceiptCheck> {
  const settled: string[] = [];
  const dead: string[] = [];
  for (let i = 0; i < ids.length; i += EXPO_RECEIPTS_BATCH) {
    const chunk = ids.slice(i, i + EXPO_RECEIPTS_BATCH);
    const res = await postToExpo(
      EXPO_RECEIPTS_URL,
      { ids: chunk },
      accessToken,
      report,
      chunk.length,
      "receipts",
    );
    if (!res) return { settled, dead, failed: true };

    const receipts = res.data;
    if (!receipts || typeof receipts !== "object" || Array.isArray(receipts)) {
      report(
        new ExpoPushError("Expo returned no receipts", res.status, null),
        "send failed",
        chunk.length,
      );
      return { settled, dead, failed: true };
    }

    const failedCodes = new Map<string, number>();
    for (const id of chunk) {
      // Only the ids we asked about; an inherited key is not a receipt.
      if (!Object.hasOwn(receipts, id)) continue;
      const receipt = (receipts as Record<string, Outcome | null>)[id];
      if (!receipt || typeof receipt !== "object") continue;
      settled.push(id);
      if (receipt.status === "error" && countError(receipt, failedCodes)) {
        dead.push(id);
      }
    }
    reportErrors(failedCodes, res.status, report, "receipt");
  }
  return { settled, dead, failed: false };
}
