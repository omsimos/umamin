import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// argon2's precompiled .wasm import only resolves in the workers pool; this
// node-pool suite pulls argon2 in transitively via actionsApp but never calls it.
vi.mock("../src/server-lib/argon2", () => ({
  hash: async () => "",
  verify: async () => false,
}));

vi.mock("../src/server-lib/posthog", () => ({
  captureRequestException: vi.fn(),
  captureServerException: vi.fn(),
}));

import { contentReportTable } from "@umamin/db/schema/content-report";
import { messageTable } from "@umamin/db/schema/message";
import { messageSenderBlockTable } from "@umamin/db/schema/message-sender-block";
import { noteTable } from "@umamin/db/schema/note";
import { notificationTable } from "@umamin/db/schema/notification";
import { postCommentTable, postTable } from "@umamin/db/schema/post";
import {
  userBlockTable,
  userFollowTable,
  userTable,
} from "@umamin/db/schema/user";
import { aesDecrypt, aesEncrypt } from "@umamin/encryption";
import { and, eq } from "drizzle-orm";
import { getMessagesPage, getMessageThread } from "../src/server-lib/data";
import type { Db } from "../src/server-lib/db";
import { NOT_FOUND_ERROR, REPORT_SELF_ERROR } from "../src/server-lib/errors";
import { __clearSessionCache } from "../src/server-lib/session";
import { authed, buildApp, callJson } from "./helpers/actions";
import { makeTestDb } from "./helpers/db";

const MOD_ENV = { MODERATOR_USERS: "u_mod" };

beforeAll(() => {
  process.env.AES_256_GCM_KEY = Buffer.from(new Uint8Array(32)).toString(
    "base64",
  );
});

let db: Db;

beforeEach(async () => {
  __clearSessionCache();
  db = await makeTestDb();
  await db.insert(userTable).values(
    ["alice", "bob", "carol", "mod"].map((id) => ({
      id,
      username: `u_${id}`,
    })),
  );
  await db.insert(userTable).values({
    id: "dana",
    username: "u_dana",
    displayName: "Dana",
    bio: "hello from dana",
  });
});

const block = (blockerId: string, blockedId: string) =>
  db.insert(userBlockTable).values({ blockerId, blockedId });

async function message(
  id: string,
  receiverId: string,
  senderId: string | null,
) {
  await db.insert(messageTable).values({
    id,
    question: "Say something nice",
    content: await aesEncrypt(`message ${id}`),
    receiverId,
    senderId,
  });
}

async function reportsOf(reporterId: string) {
  const rows = await db
    .select()
    .from(contentReportTable)
    .where(eq(contentReportTable.reporterId, reporterId));
  return Promise.all(
    rows.map(async (r) => ({
      ...r,
      snapshot: JSON.parse(await aesDecrypt(r.snapshot)) as Record<
        string,
        unknown
      >,
    })),
  );
}

describe("reportContentAction (real libSQL)", () => {
  const report = (
    userId: string,
    input: { kind: string; id: string; reason?: string },
  ) =>
    callJson(buildApp(db, authed(userId)), "reportContentAction", {
      reason: "harassment",
      ...input,
    });

  beforeEach(async () => {
    await db.insert(postTable).values([
      { id: "post-bob", authorId: "bob", content: "bob's post" },
      { id: "post-alice", authorId: "alice", content: "alice's post" },
    ]);
    await db.insert(postCommentTable).values({
      id: "comment-bob",
      postId: "post-alice",
      authorId: "bob",
      content: "bob's comment",
    });
    await db.insert(noteTable).values([
      {
        id: "note-bob",
        userId: "bob",
        content: "bob's note",
        isAnonymous: false,
      },
      {
        id: "note-carol",
        userId: "carol",
        content: "carol's secret note",
        isAnonymous: true,
      },
    ]);
  });

  describe("messages", () => {
    it("lets the receiver report one, storing the sender without returning it", async () => {
      await message("m1", "alice", "bob");

      const { json } = await report("alice", { kind: "message", id: "m1" });

      expect(json).toEqual({ success: true });
      const [row] = await reportsOf("alice");
      expect(row).toMatchObject({
        kind: "message",
        targetId: "m1",
        reportedId: "bob",
        reason: "harassment",
        snapshot: {
          text: "message m1",
          context: "Say something nice",
          author: null,
        },
      });
    });

    it("stores no account for a signed-out sender", async () => {
      await message("m1", "alice", null);
      await report("alice", { kind: "message", id: "m1" });
      expect((await reportsOf("alice"))[0]?.reportedId).toBeNull();
    });

    it("refuses anyone but the receiver, the sender included", async () => {
      await message("m1", "carol", "bob");

      for (const userId of ["alice", "bob"]) {
        const { json } = await report(userId, { kind: "message", id: "m1" });
        expect(json).toEqual({ error: NOT_FOUND_ERROR });
        expect(await reportsOf(userId)).toEqual([]);
      }
    });
  });

  describe("posts, comments and notes", () => {
    it("snapshots a post with its author", async () => {
      expect(
        (await report("alice", { kind: "post", id: "post-bob" })).json,
      ).toEqual({ success: true });
      expect((await reportsOf("alice"))[0]).toMatchObject({
        reportedId: "bob",
        snapshot: { text: "bob's post", author: "u_bob" },
      });
    });

    it("snapshots a comment with the post it is on", async () => {
      await report("carol", { kind: "comment", id: "comment-bob" });
      expect((await reportsOf("carol"))[0]?.snapshot).toMatchObject({
        text: "bob's comment",
        author: "u_bob",
        postId: "post-alice",
      });
    });

    it.each([
      ["the reporter blocked the author", "alice", "bob"],
      ["the author blocked the reporter", "bob", "alice"],
    ])("hides content across a block when %s", async (_label, a, b) => {
      await block(a, b);

      for (const [kind, id] of [
        ["post", "post-bob"],
        ["comment", "comment-bob"],
        ["note", "note-bob"],
      ] as const) {
        const { json } = await report("alice", { kind, id });
        expect(json).toEqual({ error: NOT_FOUND_ERROR });
      }
      expect(await reportsOf("alice")).toEqual([]);
    });

    it("still takes a report on an anonymous note across a block, like the notes feed shows it", async () => {
      await block("carol", "alice");

      const { json } = await report("alice", {
        kind: "note",
        id: "note-carol",
      });

      expect(json).toEqual({ success: true });
      expect((await reportsOf("alice"))[0]?.reportedId).toBe("carol");
    });

    it("answers not found for content that is gone", async () => {
      for (const kind of ["post", "comment", "note"]) {
        const { json } = await report("alice", { kind, id: "missing" });
        expect(json).toEqual({ error: NOT_FOUND_ERROR });
      }
    });

    it("refuses a report on your own content", async () => {
      const { json } = await report("alice", {
        kind: "post",
        id: "post-alice",
      });
      expect(json).toEqual({ error: REPORT_SELF_ERROR });
    });
  });

  describe("accounts", () => {
    it("snapshots the profile", async () => {
      await report("alice", { kind: "user", id: "dana", reason: "spam" });
      expect((await reportsOf("alice"))[0]).toMatchObject({
        reportedId: "dana",
        reason: "spam",
        snapshot: {
          text: "hello from dana",
          context: "Dana",
          author: "u_dana",
        },
      });
    });

    it("needs the account to exist and not be yours", async () => {
      expect(
        (await report("alice", { kind: "user", id: "nobody" })).json,
      ).toEqual({ error: NOT_FOUND_ERROR });
      expect(
        (await report("alice", { kind: "user", id: "alice" })).json,
      ).toEqual({ error: REPORT_SELF_ERROR });
    });
  });

  it("treats a repeat report as a success that writes nothing", async () => {
    const first = await report("alice", { kind: "post", id: "post-bob" });
    const again = await report("alice", {
      kind: "post",
      id: "post-bob",
      reason: "spam",
    });

    expect(again).toEqual(first);
    const rows = await reportsOf("alice");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.reason).toBe("harassment");
  });

  it("refuses an unknown kind or reason", async () => {
    expect(
      (await report("alice", { kind: "group", id: "post-bob" })).json,
    ).toHaveProperty("error");
    expect(
      (await report("alice", { kind: "post", id: "post-bob", reason: "meh" }))
        .json,
    ).toHaveProperty("error");
    expect(await reportsOf("alice")).toEqual([]);
  });
});

describe("blockMessageSenderAction (real libSQL)", () => {
  const blockSender = (userId: string, messageId: string) =>
    callJson(buildApp(db, authed(userId)), "blockMessageSenderAction", {
      messageId,
    });

  async function blocksBy(blockerId: string) {
    const rows = await db
      .select({ blockedId: userBlockTable.blockedId })
      .from(userBlockTable)
      .where(eq(userBlockTable.blockerId, blockerId));
    return rows.map((r) => r.blockedId);
  }

  async function messageExists(id: string) {
    const rows = await db
      .select({ id: messageTable.id })
      .from(messageTable)
      .where(eq(messageTable.id, id));
    return rows.length > 0;
  }

  it("answers the same whether or not the sender was signed in", async () => {
    await message("signed-in", "alice", "bob");
    await message("signed-out", "alice", null);

    const withSender = await blockSender("alice", "signed-in");
    const withoutSender = await blockSender("alice", "signed-out");

    expect(withSender).toEqual(withoutSender);
    expect(withSender).toEqual({ status: 200, json: { success: true } });
  });

  async function hiddenBlocksBy(receiverId: string) {
    const rows = await db
      .select({ senderId: messageSenderBlockTable.senderId })
      .from(messageSenderBlockTable)
      .where(eq(messageSenderBlockTable.receiverId, receiverId));
    return rows.map((r) => r.senderId);
  }

  it("never turns the sender into a visible block or touches follows", async () => {
    await message("m1", "alice", "bob");
    await db.insert(userFollowTable).values({
      followerId: "alice",
      followingId: "bob",
    });

    await blockSender("alice", "m1");

    // A user_block would list bob under alice's Blocked accounts, flip his
    // profile to blocked and drop the follow: each one names the sender.
    expect(await blocksBy("alice")).toEqual([]);
    expect(await hiddenBlocksBy("alice")).toEqual(["bob"]);
    expect(await messageExists("m1")).toBe(false);
    const follows = await db
      .select()
      .from(userFollowTable)
      .where(
        and(
          eq(userFollowTable.followerId, "alice"),
          eq(userFollowTable.followingId, "bob"),
        ),
      );
    expect(follows).toHaveLength(1);
  });

  it("silently drops the blocked sender's next anonymous message", async () => {
    await message("m1", "alice", "bob");
    await blockSender("alice", "m1");

    const sent = await callJson(
      buildApp(db, authed("bob")),
      "sendMessageAction",
      {
        question: "Say something nice",
        content: "again",
        receiverId: "alice",
      },
    );

    // The same answer a delivered message gets, so bob can't tell.
    expect(sent.json).toEqual({ success: true });
    const inbox = await db
      .select({ id: messageTable.id })
      .from(messageTable)
      .where(eq(messageTable.receiverId, "alice"));
    expect(inbox).toEqual([]);
  });

  // A refused reply alone would tell the sender they were blocked. Their
  // threads with this receiver leave their side instead, the way a user
  // block's do, while the receiver keeps every other message.
  it("hides the sender's threads from them, not from the receiver", async () => {
    await message("m1", "alice", "bob");
    await message("m2", "alice", "bob");
    await message("m3", "carol", "bob");
    await blockSender("alice", "m1");

    const sent = await getMessagesPage(db, { type: "sent", userId: "bob" });
    expect(sent.messages.map((m) => m.id)).toEqual(["m3"]);
    expect(
      await getMessageThread(db, { messageId: "m2", viewerId: "bob" }),
    ).toBeNull();

    const received = await getMessagesPage(db, {
      type: "received",
      userId: "alice",
    });
    expect(received.messages.map((m) => m.id)).toEqual(["m2"]);
    expect(
      await getMessageThread(db, { messageId: "m2", viewerId: "alice" }),
    ).not.toBeNull();
  });

  it("stops the blocked sender writing in their other threads", async () => {
    await message("m1", "alice", "bob");
    await message("m2", "alice", "bob");
    await db
      .update(messageTable)
      .set({ reply: "thanks" })
      .where(eq(messageTable.id, "m2"));
    await blockSender("alice", "m1");

    const { json } = await callJson(
      buildApp(db, authed("bob")),
      "createReplyAction",
      { messageId: "m2", content: "still here" },
    );

    expect(json).toHaveProperty("error");
  });

  // The receiver keeps writing in their own threads, but a notification
  // would send the sender to a thread they can no longer open.
  it("lets the receiver reply without notifying the hidden sender", async () => {
    await message("m1", "alice", "bob");
    await message("m2", "alice", "bob");
    await message("m3", "alice", "bob");
    await db
      .update(messageTable)
      .set({ reply: "first" })
      .where(eq(messageTable.id, "m3"));
    await blockSender("alice", "m1");

    const app = buildApp(db, authed("alice"));
    const first = await callJson(app, "createReplyAction", {
      messageId: "m2",
      content: "a first reply",
    });
    const followUp = await callJson(app, "createReplyAction", {
      messageId: "m3",
      content: "a follow-up",
    });

    expect(first.json).toHaveProperty("success", true);
    expect(followUp.json).toHaveProperty("success", true);
    const toBob = await db
      .select()
      .from(notificationTable)
      .where(eq(notificationTable.recipientId, "bob"));
    expect(toBob).toEqual([]);
  });

  it("only deletes a message from a signed-out sender", async () => {
    await message("m1", "alice", null);

    await blockSender("alice", "m1");

    expect(await blocksBy("alice")).toEqual([]);
    expect(await hiddenBlocksBy("alice")).toEqual([]);
    expect(await messageExists("m1")).toBe(false);
  });

  it("refuses anyone but the receiver and leaves the message", async () => {
    await message("m1", "carol", "bob");

    const { json } = await blockSender("alice", "m1");

    expect(json).toEqual({ error: NOT_FOUND_ERROR });
    expect(await blocksBy("alice")).toEqual([]);
    expect(await messageExists("m1")).toBe(true);
  });
});

describe("resolveContentReportAction (real libSQL)", () => {
  async function seedReport() {
    const [row] = await db
      .insert(contentReportTable)
      .values({
        kind: "user",
        targetId: "bob",
        reporterId: "alice",
        reportedId: "bob",
        reason: "spam",
        snapshot: await aesEncrypt(JSON.stringify({ text: null })),
      })
      .returning({ id: contentReportTable.id });
    return row?.id ?? "";
  }

  async function isOpen(id: string) {
    const [row] = await db
      .select({ resolvedAt: contentReportTable.resolvedAt })
      .from(contentReportTable)
      .where(eq(contentReportTable.id, id));
    return row?.resolvedAt === null;
  }

  const resolve = (userId: string, id: string) =>
    callJson(
      buildApp(db, authed(userId)),
      "resolveContentReportAction",
      { id, resolution: "actioned" },
      MOD_ENV,
    );

  it("gives a non-moderator the same not found as a missing report", async () => {
    const id = await seedReport();

    expect((await resolve("carol", id)).json).toEqual({
      error: NOT_FOUND_ERROR,
    });
    expect((await resolve("carol", "missing")).json).toEqual({
      error: NOT_FOUND_ERROR,
    });
    expect(await isOpen(id)).toBe(true);
  });

  it("lets a moderator close a report once, recording who", async () => {
    const id = await seedReport();

    expect((await resolve("mod", id)).json).toEqual({ success: true });
    expect((await resolve("mod", id)).json).toEqual({
      error: NOT_FOUND_ERROR,
    });

    const [row] = await db
      .select()
      .from(contentReportTable)
      .where(eq(contentReportTable.id, id));
    expect(row).toMatchObject({ resolvedById: "mod", resolution: "actioned" });
  });
});
