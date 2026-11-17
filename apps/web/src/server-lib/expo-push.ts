import type { NativePushData } from "@umamin/contracts/push";

// Native push for the Expo app, through Expo's push service, which forwards
// to APNs and FCM. Messages carry the same type-derived copy as Web Push and
// never any message or comment content.

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
// Expo rejects a request with more than 100 messages.
export const EXPO_PUSH_BATCH = 100;
// A send is best effort and runs in waitUntil or a cron, so a slow Expo must
// not hold the isolate.
const EXPO_PUSH_TIMEOUT_MS = 5_000;
// Same retention as the Web Push TTL in server-lib/push.ts.
const EXPO_PUSH_TTL_SECONDS = 3600;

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

type Ticket = {
  status?: string;
  details?: { error?: string };
};

// Ticket errors that mean our setup is wrong, not that one device is gone.
const MISCONFIGURED = new Set([
  "InvalidCredentials",
  "MismatchSenderId",
  "MessageTooBig",
]);

/**
 * Sends the messages in batches of 100 and returns the tokens Expo reports as
 * `DeviceNotRegistered`, for the caller to prune. Never throws.
 *
 * Only push tickets are read. Expo can also report a dead device later in a
 * push receipt, which this does not fetch.
 */
export async function sendExpoPush(
  messages: ExpoPushMessage[],
  accessToken: string | undefined,
  report: ExpoFailureReport,
): Promise<string[]> {
  const dead: string[] = [];
  for (let i = 0; i < messages.length; i += EXPO_PUSH_BATCH) {
    const batch = messages.slice(i, i + EXPO_PUSH_BATCH);
    dead.push(...(await sendBatch(batch, accessToken, report)));
  }
  return dead;
}

async function sendBatch(
  batch: ExpoPushMessage[],
  accessToken: string | undefined,
  report: ExpoFailureReport,
): Promise<string[]> {
  let res: Response;
  try {
    res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(EXPO_PUSH_TIMEOUT_MS),
    });
  } catch (err) {
    console.error("expo push send failed", err);
    report(err, "send failed", batch.length);
    return [];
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
      `Expo push request failed with ${res.status}`,
      res.status,
      code,
    );
    console.error("expo push rejected", { status: res.status, code });
    if (res.status === 401 || res.status === 403) {
      report(err, "expo rejected", batch.length);
    } else if (res.status !== 429 && res.status < 500) {
      report(err, "send failed", batch.length);
    }
    return [];
  }

  // Tickets come back in the order the messages went out.
  const tickets = Array.isArray(body?.data) ? (body.data as Ticket[]) : null;
  if (!tickets || tickets.length !== batch.length) {
    report(
      new ExpoPushError("Expo push returned no tickets", res.status, null),
      "send failed",
      batch.length,
    );
    return [];
  }

  const dead: string[] = [];
  const failedCodes = new Map<string, number>();
  tickets.forEach((ticket, index) => {
    if (ticket?.status !== "error") return;
    const code = ticket.details?.error ?? "unknown";
    if (code === "DeviceNotRegistered") {
      const token = batch[index]?.to;
      if (token) dead.push(token);
      return;
    }
    failedCodes.set(code, (failedCodes.get(code) ?? 0) + 1);
  });

  // One report per code per batch: a bad credential fails every message.
  for (const [code, devices] of failedCodes) {
    console.error("expo push ticket error", { code, devices });
    if (code === "MessageRateExceeded") continue;
    report(
      new ExpoPushError(`Expo push ticket error: ${code}`, res.status, code),
      MISCONFIGURED.has(code) ? "expo rejected" : "send failed",
      devices,
    );
  }

  return dead;
}
