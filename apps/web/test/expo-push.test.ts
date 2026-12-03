import { pushTicketTable } from "@umamin/db/schema/push-ticket";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../src/server-lib/db";
import {
  EXPO_PUSH_URL,
  type ExpoPushMessage,
  expoPushMessage,
  sendExpoPush,
} from "../src/server-lib/expo-push";
import { makeTestDb } from "./helpers/db";

const token = (i: number) => `ExponentPushToken[device-${i}]`;
const messages = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    expoPushMessage(token(i), { title: "t", url: "/inbox", tag: "message:" }),
  );

type Ticket = { status: string; id?: string; details?: { error: string } };
const ok = (): Ticket => ({ status: "ok" });
const err = (code: string): Ticket => ({
  status: "error",
  details: { error: code },
});

// Answers each request with one ticket per message, chosen per token.
function respondWith(ticketFor: (to: string) => Ticket) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(init.body as string) as ExpoPushMessage[];
    return Response.json({ data: sent.map((m) => ticketFor(m.to)) });
  });
}

describe("sendExpoPush", () => {
  let fetchMock: ReturnType<typeof respondWith>;
  let db: Db;
  const report = vi.fn();

  beforeEach(async () => {
    db = await makeTestDb();
    report.mockReset();
    fetchMock = respondWith(ok);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const sentBatches = () =>
    fetchMock.mock.calls.map(
      ([, init]) => JSON.parse(init.body as string) as ExpoPushMessage[],
    );

  it("sends at most 100 messages per request, in order", async () => {
    await sendExpoPush(db, messages(250), undefined, report);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.every(([url]) => url === EXPO_PUSH_URL)).toBe(
      true,
    );
    const batches = sentBatches();
    expect(batches.map((b) => b.length)).toEqual([100, 100, 50]);
    expect(batches.flat().map((m) => m.to)).toEqual(
      messages(250).map((m) => m.to),
    );
  });

  it("sends the access token only when there is one", async () => {
    await sendExpoPush(db, messages(1), "secret", report);
    await sendExpoPush(db, messages(1), undefined, report);

    const auth = fetchMock.mock.calls.map(
      ([, init]) =>
        (init.headers as Record<string, string>).authorization ?? null,
    );
    expect(auth).toEqual(["Bearer secret", null]);
  });

  it("returns DeviceNotRegistered tokens to prune and reports nothing", async () => {
    vi.stubGlobal(
      "fetch",
      respondWith((to) =>
        to === token(1) || to === token(3) ? err("DeviceNotRegistered") : ok(),
      ),
    );

    const dead = await sendExpoPush(db, messages(4), undefined, report);

    expect(dead).toEqual([token(1), token(3)]);
    expect(report).not.toHaveBeenCalled();
  });

  it("does not prune on other ticket errors, and reports a bad credential once", async () => {
    vi.stubGlobal(
      "fetch",
      respondWith(() => err("InvalidCredentials")),
    );

    const dead = await sendExpoPush(db, messages(3), undefined, report);

    expect(dead).toEqual([]);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.any(Error), "expo rejected", 3);
  });

  it("only logs a rate limit, from a ticket or the whole request", async () => {
    vi.stubGlobal(
      "fetch",
      respondWith(() => err("MessageRateExceeded")),
    );
    expect(await sendExpoPush(db, messages(2), undefined, report)).toEqual([]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { errors: [{ code: "TOO_MANY_REQUESTS" }] },
          { status: 429 },
        ),
      ),
    );
    expect(await sendExpoPush(db, messages(2), undefined, report)).toEqual([]);

    expect(report).not.toHaveBeenCalled();
  });

  it("reports a rejected access token as our configuration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ errors: [{ code: "UNAUTHORIZED" }] }, { status: 401 }),
      ),
    );

    expect(await sendExpoPush(db, messages(2), "stale", report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(expect.any(Error), "expo rejected", 2);
  });

  it("reports a network failure without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network down");
      }),
    );

    await expect(
      sendExpoPush(db, messages(1), undefined, report),
    ).resolves.toEqual([]);
    expect(report).toHaveBeenCalledWith(
      expect.any(TypeError),
      "send failed",
      1,
    );
  });

  it("saves each ok ticket with its token for the receipt check", async () => {
    vi.stubGlobal(
      "fetch",
      respondWith((to) =>
        to === token(1)
          ? err("DeviceNotRegistered")
          : to === token(2)
            ? err("MessageRateExceeded")
            : { status: "ok", id: `receipt-${to}` },
      ),
    );

    await sendExpoPush(db, messages(4), undefined, report);

    const saved = await db
      .select({ id: pushTicketTable.id, token: pushTicketTable.token })
      .from(pushTicketTable);
    expect(saved.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: `receipt-${token(0)}`, token: token(0) },
      { id: `receipt-${token(3)}`, token: token(3) },
    ]);
  });

  it("still returns dead tokens when saving the tickets fails", async () => {
    vi.stubGlobal(
      "fetch",
      respondWith((to) =>
        to === token(0)
          ? err("DeviceNotRegistered")
          : { status: "ok", id: `receipt-${to}` },
      ),
    );
    vi.spyOn(db, "batch").mockRejectedValueOnce(new Error("turso down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      sendExpoPush(db, messages(2), undefined, report),
    ).resolves.toEqual([token(0)]);
    expect(report).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("keeps a token out of the error it reports", async () => {
    vi.stubGlobal(
      "fetch",
      respondWith(() => err("SomethingNew")),
    );

    await sendExpoPush(db, messages(1), undefined, report);

    const [reported] = report.mock.calls[0] ?? [];
    expect(String((reported as Error).message)).not.toContain("PushToken");
  });
});

describe("expoPushMessage", () => {
  it("carries the url and tag as data and nothing from the content", () => {
    expect(
      expoPushMessage(token(0), {
        title: "You received an anonymous message",
        url: "/inbox",
        tag: "message:",
      }),
    ).toEqual({
      to: token(0),
      title: "You received an anonymous message",
      data: { url: "/inbox", tag: "message:" },
      sound: "default",
      ttl: 3600,
      priority: "high",
    });
  });
});
