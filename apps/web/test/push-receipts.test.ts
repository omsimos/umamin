import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushTicketTable } from "@umamin/db/schema/push-ticket";
import { userTable } from "@umamin/db/schema/user";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_PUSH_CATEGORIES } from "../src/lib/push-prefs";
import type { Db } from "../src/server-lib/db";
import { EXPO_RECEIPTS_URL } from "../src/server-lib/expo-push";
import { deliverNativePush } from "../src/server-lib/notification-push";
import {
  dueTicketsQuery,
  processPushReceipts,
  staleTicketsDelete,
} from "../src/server-lib/push-receipts";
import { makeTestDb } from "./helpers/db";
import { seedPushDevices } from "./helpers/push-devices";

const NOW = Date.UTC(2026, 10, 17, 4);
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

type Receipt = { status: string; details?: { error: string } };
const dead: Receipt = {
  status: "error",
  details: { error: "DeviceNotRegistered" },
};

describe("push receipts (real libSQL)", () => {
  let db: Db;
  // What Expo has a receipt for. Ids missing here get no entry in `data`,
  // the way Expo answers before a receipt is ready.
  let receipts: Record<string, Receipt>;
  const report = vi.fn();
  const expoFetch = vi.fn(async (_url: string, init: RequestInit) => {
    const { ids } = JSON.parse(init.body as string) as { ids: string[] };
    return Response.json({
      data: Object.fromEntries(
        ids.filter((id) => receipts[id]).map((id) => [id, receipts[id]]),
      ),
    });
  });
  const askedFor = () =>
    expoFetch.mock.calls.flatMap(
      ([, init]) => (JSON.parse(init.body as string) as { ids: string[] }).ids,
    );

  async function user(id: string) {
    await db
      .insert(userTable)
      .values({ id, username: `u_${id}`, pushPrefs: ALL_PUSH_CATEGORIES });
  }

  // A phone that last registered `registeredAgo` before NOW.
  async function phone(userId: string, token: string, registeredAgo = HOUR) {
    await seedPushDevices(db, {
      userId,
      token,
      platform: "ios",
      createdAt: new Date(NOW - registeredAgo),
    });
  }

  async function ticket(id: string, token: string, age: number) {
    await db
      .insert(pushTicketTable)
      .values({ id, token, createdAt: new Date(NOW - age) });
  }

  const ticketIds = async () =>
    (await db.select({ id: pushTicketTable.id }).from(pushTicketTable))
      .map((r) => r.id)
      .sort();
  const tokensOf = async (userId: string) =>
    (
      await db
        .select({ token: pushDeviceTable.token })
        .from(pushDeviceTable)
        .where(eq(pushDeviceTable.userId, userId))
    ).map((r) => r.token);
  const prefsOf = async (userId: string) =>
    (
      await db
        .select({ pushPrefs: userTable.pushPrefs })
        .from(userTable)
        .where(eq(userTable.id, userId))
    )[0]?.pushPrefs;

  beforeEach(async () => {
    db = await makeTestDb();
    receipts = {};
    report.mockReset();
    expoFetch.mockClear();
    vi.stubGlobal("fetch", expoFetch);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("prunes a phone a receipt reports as gone, with its tickets and the owner's prefs", async () => {
    await user("a");
    await phone("a", "tok-a");
    await ticket("t1", "tok-a", 20 * MIN);
    await ticket("t2", "tok-a", 30 * MIN);
    receipts = { t1: dead, t2: dead };

    const result = await processPushReceipts(db, {}, report, NOW);

    expect(await tokensOf("a")).toEqual([]);
    expect(await ticketIds()).toEqual([]);
    // It was the only device, so the account no longer reads as pushable.
    expect(await prefsOf("a")).toBe(0);
    expect(result).toMatchObject({ due: 2, settled: 2, pruned: 1 });
    expect(report).not.toHaveBeenCalled();
  });

  it("only clears the ticket when the receipt is ok", async () => {
    await user("a");
    await phone("a", "tok-a");
    await ticket("t1", "tok-a", 20 * MIN);
    receipts = { t1: { status: "ok" } };

    await processPushReceipts(db, {}, report, NOW);

    expect(await tokensOf("a")).toEqual(["tok-a"]);
    expect(await prefsOf("a")).toBe(ALL_PUSH_CATEGORIES);
    expect(await ticketIds()).toEqual([]);
  });

  it("doesn't ask about tickets younger than 15 minutes", async () => {
    await ticket("fresh", "tok-a", 14 * MIN);
    receipts = { fresh: dead };

    const result = await processPushReceipts(db, {}, report, NOW);

    expect(expoFetch).not.toHaveBeenCalled();
    expect(await ticketIds()).toEqual(["fresh"]);
    expect(result.due).toBe(0);
  });

  it("keeps a ticket Expo has no receipt for yet", async () => {
    await ticket("t1", "tok-a", 20 * MIN);

    await processPushReceipts(db, {}, report, NOW);

    expect(askedFor()).toEqual(["t1"]);
    expect(await ticketIds()).toEqual(["t1"]);
  });

  it("sweeps tickets past 24 hours without asking for their receipts", async () => {
    await ticket("stale", "tok-a", 25 * HOUR);
    await ticket("due", "tok-b", 20 * MIN);

    const result = await processPushReceipts(db, {}, report, NOW);

    expect(askedFor()).toEqual(["due"]);
    expect(await ticketIds()).toEqual(["due"]);
    expect(result.swept).toBe(1);
  });

  it("sweeps stale tickets even when every ticket read is stale", async () => {
    await ticket("old-1", "tok-a", 30 * HOUR);
    await ticket("old-2", "tok-a", 26 * HOUR);

    await processPushReceipts(db, {}, report, NOW);

    expect(expoFetch).not.toHaveBeenCalled();
    expect(await ticketIds()).toEqual([]);
  });

  it("leaves every ticket for the next run when the receipts request fails", async () => {
    await user("a");
    await phone("a", "tok-a");
    await ticket("t1", "tok-a", 20 * MIN);
    await ticket("t2", "tok-a", 40 * MIN);

    expoFetch.mockImplementationOnce(async () =>
      Response.json({ errors: [{ code: "INTERNAL" }] }, { status: 503 }),
    );
    const outage = await processPushReceipts(db, {}, report, NOW);
    expect(outage.failed).toBe(true);
    // 5xx is push-service weather: logged, not reported.
    expect(report).not.toHaveBeenCalled();

    expoFetch.mockImplementationOnce(async () => {
      throw new TypeError("network down");
    });
    await processPushReceipts(db, {}, report, NOW);
    expect(report).toHaveBeenCalledWith(
      expect.any(TypeError),
      "send failed",
      2,
    );

    expect(await ticketIds()).toEqual(["t1", "t2"]);
    expect(await tokensOf("a")).toEqual(["tok-a"]);
  });

  it("reports a rejected access token as our configuration", async () => {
    await ticket("t1", "tok-a", 20 * MIN);
    expoFetch.mockImplementationOnce(async () =>
      Response.json({ errors: [{ code: "UNAUTHORIZED" }] }, { status: 401 }),
    );

    await processPushReceipts(db, { EXPO_ACCESS_TOKEN: "stale" }, report, NOW);

    expect(report).toHaveBeenCalledWith(expect.any(Error), "expo rejected", 1);
    expect(await ticketIds()).toEqual(["t1"]);
  });

  it("sends the access token only when there is one", async () => {
    await ticket("t1", "tok-a", 20 * MIN);
    await processPushReceipts(db, { EXPO_ACCESS_TOKEN: "secret" }, report, NOW);
    await processPushReceipts(db, {}, report, NOW);

    expect(expoFetch.mock.calls.map(([url]) => url)).toEqual([
      EXPO_RECEIPTS_URL,
      EXPO_RECEIPTS_URL,
    ]);
    expect(
      expoFetch.mock.calls.map(
        ([, init]) =>
          (init.headers as Record<string, string>).authorization ?? null,
      ),
    ).toEqual(["Bearer secret", null]);
  });

  it("keeps a phone that registered again after the push went out", async () => {
    await user("a");
    // Reinstalled or relaunched 5 minutes ago, after the 20-minute-old send.
    await phone("a", "tok-a", 5 * MIN);
    await ticket("t1", "tok-a", 20 * MIN);
    receipts = { t1: dead };

    const result = await processPushReceipts(db, {}, report, NOW);

    expect(await tokensOf("a")).toEqual(["tok-a"]);
    expect(await ticketIds()).toEqual([]);
    expect(result.pruned).toBe(0);
  });

  it("reports other receipt errors once per code and keeps the device", async () => {
    await user("a");
    await phone("a", "tok-a");
    await phone("a", "tok-b");
    await ticket("t1", "tok-a", 20 * MIN);
    await ticket("t2", "tok-b", 20 * MIN);
    const bad = { status: "error", details: { error: "InvalidCredentials" } };
    receipts = { t1: bad, t2: bad };

    await processPushReceipts(db, {}, report, NOW);

    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.any(Error), "expo rejected", 2);
    expect((await tokensOf("a")).sort()).toEqual(["tok-a", "tok-b"]);
    expect(await ticketIds()).toEqual([]);
  });

  it("asks for at most 1,000 receipts per request, oldest first", async () => {
    await db.insert(pushTicketTable).values(
      Array.from({ length: 1500 }, (_, i) => ({
        id: `t${String(i).padStart(4, "0")}`,
        token: "tok-a",
        // t0000 is the oldest.
        createdAt: new Date(NOW - 20 * MIN - (1500 - i) * 1000),
      })),
    );

    await processPushReceipts(db, {}, report, NOW);

    const batches = expoFetch.mock.calls.map(
      ([, init]) => (JSON.parse(init.body as string) as { ids: string[] }).ids,
    );
    expect(batches.map((b) => b.length)).toEqual([1000, 500]);
    expect(batches[0]?.[0]).toBe("t0000");
  });

  it("prunes a phone whose receipt from a real send comes back dead", async () => {
    // Ticket rows take created_at from the database clock, so this test runs
    // on the real one.
    const now = Date.now();
    await user("a");
    await seedPushDevices(db, {
      userId: "a",
      token: "tok-a",
      platform: "android",
      createdAt: new Date(now - HOUR),
    });
    expoFetch.mockImplementationOnce(async () =>
      Response.json({ data: [{ status: "ok", id: "from-send" }] }),
    );
    await deliverNativePush(
      db,
      {},
      [{ userId: "a", token: "tok-a" }],
      () => ({ title: "t", url: "/inbox", tag: "message:" }),
      report,
    );
    expect(await ticketIds()).toEqual(["from-send"]);
    receipts = { "from-send": dead };

    await processPushReceipts(db, {}, report, now + 10 * MIN);
    expect(await tokensOf("a")).toEqual(["tok-a"]);

    await processPushReceipts(db, {}, report, now + 16 * MIN);
    expect(await tokensOf("a")).toEqual([]);
    expect(await ticketIds()).toEqual([]);
  });
});

// The cron runs every five minutes, and Turso bills each row read. Pin both
// ranges on push_ticket_created_idx so an edit that turns either into a scan
// fails here.
describe("push receipt query plan", () => {
  async function plan(
    db: Db,
    query: { toSQL(): { sql: string; params: unknown[] } },
  ) {
    const { sql: text, params } = query.toSQL();
    const rows = await db.all<{ detail: string }>(
      sql.join([
        sql.raw("EXPLAIN QUERY PLAN "),
        sql.raw(text.replace(/\?/g, () => String(params.shift()))),
      ]),
    );
    return rows.map((r) => r.detail).join(" | ");
  }

  it("reads due tickets through the created_at index", async () => {
    const db = await makeTestDb();
    const detail = await plan(db, dueTicketsQuery(db, NOW));
    expect(detail).toContain("push_ticket_created_idx");
    expect(detail).not.toMatch(/SCAN "?push_ticket"?(?!_)/);
  });

  it("sweeps stale tickets through the created_at index", async () => {
    const db = await makeTestDb();
    const detail = await plan(db, staleTicketsDelete(db, NOW));
    expect(detail).toContain("push_ticket_created_idx");
  });
});
