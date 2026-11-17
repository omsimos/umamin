import { messageReplyTable, messageTable } from "@umamin/db/schema/message";
import { messageSenderBlockTable } from "@umamin/db/schema/message-sender-block";
import { noteTable } from "@umamin/db/schema/note";
import { userBlockTable, userTable } from "@umamin/db/schema/user";
import { aesEncrypt } from "@umamin/encryption";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import * as z from "zod";
import { action } from "../../server-lib/action";
import { matchesBlockedWords } from "../../server-lib/blocked-words";
import { formatContent } from "../../server-lib/content";
import { classifyContent } from "../../server-lib/content-classifier";
import { scoreColumns } from "../../server-lib/content-label";
import type { Db } from "../../server-lib/db";
import { ACCESS_BLOCKED_ERROR } from "../../server-lib/errors";
import { extractClientIp, rateLimitKeyForIp } from "../../server-lib/ip";
import { isIpDenied } from "../../server-lib/ip-denylist";
import { idSchema } from "../../server-lib/schema";
import { ctxDb, defer, notifyLater } from "./_shared";

export const deleteMessageHandler = action(
  {
    schema: idSchema,
    rateLimit: {
      name: "write",
      key: ({ session }) => `delmsg:${session.userId}`,
    },
  },
  async (id, { session, c }) => {
    await ctxDb(c)
      .delete(messageTable)
      .where(
        and(
          eq(messageTable.id, id),
          eq(messageTable.receiverId, session.userId),
        ),
      );
    return { success: true };
  },
);

export const openMessageHandler = action(
  {
    schema: z.object({ messageId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `openmsg:${session.userId}`,
    },
  },
  async ({ messageId }, { session, c }) => {
    const updated = await ctxDb(c)
      .update(messageTable)
      .set({ openedAt: new Date() })
      .where(
        and(
          eq(messageTable.id, messageId),
          eq(messageTable.receiverId, session.userId),
          isNull(messageTable.openedAt),
        ),
      )
      .returning({ id: messageTable.id });

    return { success: true, opened: updated.length > 0 };
  },
);

// Both sides of a thread post here; the role is derived server-side from the
// message row, never from the client. The receiver's FIRST reply still lands
// on the legacy message.reply column (keeps the www rollback rendering and the
// list preview); every later entry — either side — is a message_reply row. The
// sender may only continue once the receiver has replied, i.e. reply is set.
export const createReplyHandler = action(
  {
    schema: z.object({
      messageId: idSchema,
      content: z
        .string()
        .trim()
        .min(1, { error: "Content cannot be empty" })
        .max(2000, { error: "Content cannot exceed 2000 characters" }),
    }),
    rateLimit: {
      name: "message",
      key: ({ session }) => `reply:${session.userId}`,
    },
  },
  async ({ messageId, content }, { session, c }) => {
    const db = ctxDb(c);

    const [msg] = await db
      .select({
        id: messageTable.id,
        receiverId: messageTable.receiverId,
        senderId: messageTable.senderId,
        reply: messageTable.reply,
        // Plaintext, unlike the content and replies.
        question: messageTable.question,
      })
      .from(messageTable)
      .where(eq(messageTable.id, messageId))
      .limit(1);

    const isReceiver = msg?.receiverId === session.userId;
    const isSender = msg != null && msg.senderId === session.userId;

    if (!msg || (!isReceiver && !isSender)) {
      return { error: "Message not found" };
    }

    if (isSender && !msg.reply) {
      return { error: "You can reply once they respond" };
    }

    const formatted = formatContent(content);
    if (!formatted) {
      return { error: "Content cannot be empty" };
    }

    // Independent guards share one round trip (Tokyo RTs dominate latency).
    const [blockedRows, hiddenBlockRows, receiverRows] = await Promise.all([
      msg.senderId
        ? db
            .select({ id: userBlockTable.id })
            .from(userBlockTable)
            .where(
              or(
                and(
                  eq(userBlockTable.blockerId, msg.receiverId),
                  eq(userBlockTable.blockedId, msg.senderId),
                ),
                and(
                  eq(userBlockTable.blockerId, msg.senderId),
                  eq(userBlockTable.blockedId, msg.receiverId),
                ),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
      // Only the sender's side is cut off by a hidden block; the receiver
      // chose it and can still write in their own threads. Their replies just
      // don't notify a sender who can no longer see the thread.
      msg.senderId
        ? hiddenSenderBlock(db, msg.receiverId, msg.senderId)
        : Promise.resolve([]),
      isSender
        ? db
            .select({
              blockedWords: userTable.blockedWords,
              messageFilter: userTable.messageFilter,
              question: userTable.question,
            })
            .from(userTable)
            .where(eq(userTable.id, msg.receiverId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    // Blocks hide the message from both lists, so a blocked thread reads as
    // gone here too — same signal, no new block-detection surface.
    const hiddenBlocked = hiddenBlockRows.length > 0;
    if (blockedRows.length > 0 || (isSender && hiddenBlocked)) {
      return { error: "Message not found" };
    }

    if (isSender) {
      // Same silent drop as sendMessage: the receiver's filters must not be
      // probeable through the thread.
      const receiver = receiverRows[0];
      if (!receiver || matchesBlockedWords(formatted, receiver.blockedWords)) {
        return { success: true };
      }
    }

    // Only the sender's follow-ups, and only for a receiver who opted in: a
    // message to anyone else never leaves the server for classification.
    const [encrypted, scores] = await Promise.all([
      aesEncrypt(formatted),
      isSender && receiverRows[0]?.messageFilter
        ? classifyContent(
            c.env,
            {
              kind: "message",
              text: formatted,
              // Threads from before the send path checked the question can
              // hold one the sender typed, which must not soften their
              // follow-ups. Only the receiver's own current question counts.
              question:
                msg.question === receiverRows[0].question ? msg.question : null,
            },
            { defer: defer(c) },
          )
        : Promise.resolve(null),
    ]);
    const now = new Date();

    if (isReceiver && !msg.reply) {
      const updated = await db
        .update(messageTable)
        .set({
          reply: encrypted,
          lastReplyAt: now,
          receiverReadAt: now,
        })
        .where(and(eq(messageTable.id, messageId), isNull(messageTable.reply)))
        .returning({ id: messageTable.id });

      if (updated.length === 0) {
        return { error: "Message not found" };
      }

      if (msg.senderId && !hiddenBlocked) {
        notifyLater(c, db, {
          recipientId: msg.senderId,
          type: "reply",
          targetId: messageId,
          actorId: session.userId,
          blockChecked: true,
        });
      }

      return { success: true, reply: formatted, updatedAt: now };
    }

    // One atomic round trip: the reply row plus the parent bump land together
    // (no window where the row exists but lastReplyAt lags). Writing the
    // author's own watermark keeps their reply from reading as unread to
    // themselves; updatedAt is pinned because $onUpdate would otherwise stamp
    // this metadata write as if the legacy reply content changed.
    const [inserted] = await db.batch([
      db
        .insert(messageReplyTable)
        .values({
          messageId,
          fromSender: isSender,
          content: encrypted,
          ...scoreColumns(scores),
        })
        .returning({
          id: messageReplyTable.id,
          createdAt: messageReplyTable.createdAt,
        }),
      db
        .update(messageTable)
        .set({
          lastReplyAt: now,
          ...(isSender ? { senderReadAt: now } : { receiverReadAt: now }),
          updatedAt: sql`${messageTable.updatedAt}`,
        })
        .where(eq(messageTable.id, messageId)),
    ]);
    const row = inserted[0];

    if (isSender) {
      notifyLater(
        c,
        db,
        // Actor stays null — a thread notification must never name the
        // anonymous sender.
        { recipientId: msg.receiverId, type: "thread", targetId: messageId },
      );
    } else if (msg.senderId && !hiddenBlocked) {
      notifyLater(c, db, {
        recipientId: msg.senderId,
        type: "reply",
        targetId: messageId,
        actorId: session.userId,
        blockChecked: true,
      });
    }

    return {
      success: true,
      entry: {
        id: row.id,
        content: formatted,
        fromSender: isSender,
        createdAt: row.createdAt,
      },
    };
  },
);

// Watermark write on thread open, called once when the thread page mounts,
// never per fetch, and skipped client-side when there is nothing unread. One statement: each side's CASE moves only its own
// watermark (a non-participant matches neither), the receiver's first open
// also unseals (openedAt, replacing a second openMessage call), and updatedAt
// is pinned so a read never restamps the legacy reply's displayed time.
export const markThreadReadHandler = action(
  {
    schema: z.object({ messageId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `threadread:${session.userId}`,
    },
  },
  async ({ messageId }, { session, c }) => {
    const db = ctxDb(c);

    await db
      .update(messageTable)
      .set({
        receiverReadAt: sql`CASE WHEN ${messageTable.receiverId} = ${session.userId} THEN unixepoch() ELSE ${messageTable.receiverReadAt} END`,
        senderReadAt: sql`CASE WHEN ${messageTable.senderId} = ${session.userId} THEN unixepoch() ELSE ${messageTable.senderReadAt} END`,
        openedAt: sql`CASE WHEN ${messageTable.receiverId} = ${session.userId} THEN COALESCE(${messageTable.openedAt}, unixepoch()) ELSE ${messageTable.openedAt} END`,
        updatedAt: sql`${messageTable.updatedAt}`,
      })
      .where(
        and(
          eq(messageTable.id, messageId),
          or(
            eq(messageTable.receiverId, session.userId),
            eq(messageTable.senderId, session.userId),
          ),
        ),
      );

    return { success: true };
  },
);

const sendMessageSchema = z.object({
  question: z.string().trim().min(1).max(500),
  content: z.string().trim().min(1).max(2000),
  receiverId: idSchema,
});

export const sendMessageHandler = action(
  {
    schema: sendMessageSchema,
    auth: "none",
    // Anonymous vector: IP-keyed limiter runs BEFORE the session lookup.
    rateLimit: {
      name: "message",
      key: ({ c }) =>
        `msg:${rateLimitKeyForIp(extractClientIp((n) => c.req.header(n)))}`,
    },
  },
  async ({ question, content, receiverId }, { session, c }) => {
    const db = ctxDb(c);
    const ip = extractClientIp((n) => c.req.header(n));

    if (await isIpDenied(c.env.KV, ip)) {
      return { error: ACCESS_BLOCKED_ERROR };
    }

    const senderId = session?.userId ?? null;

    if (receiverId === senderId) {
      return { error: "You can't send a message to yourself" };
    }

    const [blockedRows, hiddenBlockRows, receiverRows, noteRows] =
      await Promise.all([
        senderId
          ? db
              .select({ id: userBlockTable.id })
              .from(userBlockTable)
              .where(
                or(
                  and(
                    eq(userBlockTable.blockerId, receiverId),
                    eq(userBlockTable.blockedId, senderId),
                  ),
                  and(
                    eq(userBlockTable.blockerId, senderId),
                    eq(userBlockTable.blockedId, receiverId),
                  ),
                ),
              )
              .limit(1)
          : Promise.resolve([]),
        senderId
          ? hiddenSenderBlock(db, receiverId, senderId)
          : Promise.resolve([]),
        db
          .select({
            quietMode: userTable.quietMode,
            blockedWords: userTable.blockedWords,
            messageFilter: userTable.messageFilter,
            question: userTable.question,
          })
          .from(userTable)
          .where(eq(userTable.id, receiverId))
          .limit(1),
        // A reply to a non-anonymous note carries that note as its question.
        db
          .select({ id: noteTable.id })
          .from(noteTable)
          .where(
            and(
              eq(noteTable.userId, receiverId),
              eq(noteTable.content, question),
              // An anonymous note's text must never act as the receiver's
              // question: the sender's Sent list shows whether it was kept,
              // which would confirm who wrote it. The UI only offers replies
              // to non-anonymous notes.
              eq(noteTable.isAnonymous, false),
            ),
          )
          .limit(1),
      ]);

    // The receiver used "Block sender" on an earlier message from this
    // account. Dropped like a block, so the sender can't tell.
    const blocked = blockedRows[0] ?? hiddenBlockRows[0];
    const receiver = receiverRows[0];

    if (blocked || !receiver || receiver.quietMode) {
      return { success: true };
    }

    // The receiver sees the question as their own prompt, outside any cover,
    // so it must be text they wrote: their profile question or their note. A
    // stale or hand-crafted one falls back to the profile question instead of
    // reaching them past blocked words and the message filter.
    const storedQuestion =
      question === receiver.question || noteRows.length > 0
        ? question
        : receiver.question;

    const formattedContent = formatContent(content);
    if (matchesBlockedWords(formattedContent, receiver.blockedWords)) {
      return { success: true };
    }

    // Classified only for a receiver who opted in. A flagged message is still
    // delivered (covered), so the sender learns nothing from the outcome.
    const [encryptedContent, scores] = await Promise.all([
      aesEncrypt(formattedContent),
      receiver.messageFilter
        ? classifyContent(
            c.env,
            {
              kind: "message",
              text: formattedContent,
              question: storedQuestion,
            },
            { defer: defer(c) },
          )
        : Promise.resolve(null),
    ]);

    await db.insert(messageTable).values({
      senderId,
      receiverId,
      question: storedQuestion,
      content: encryptedContent,
      ...scoreColumns(scores),
    });

    notifyLater(c, db, { recipientId: receiverId, type: "message" });

    return { success: true };
  },
);

// A "Block sender" row from the receiver for this sender (see
// packages/db/src/schema/message-sender-block.ts). A primary-key point read.
function hiddenSenderBlock(db: Db, receiverId: string, senderId: string) {
  return db
    .select({ receiverId: messageSenderBlockTable.receiverId })
    .from(messageSenderBlockTable)
    .where(
      and(
        eq(messageSenderBlockTable.receiverId, receiverId),
        eq(messageSenderBlockTable.senderId, senderId),
      ),
    )
    .limit(1);
}
