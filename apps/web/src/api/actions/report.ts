import {
  CONTENT_REPORT_KINDS,
  CONTENT_REPORT_REASONS,
} from "@umamin/contracts/report";
import { contentReportTable } from "@umamin/db/schema/content-report";
import { messageTable } from "@umamin/db/schema/message";
import { messageSenderBlockTable } from "@umamin/db/schema/message-sender-block";
import { aesEncrypt } from "@umamin/encryption";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import * as z from "zod";
import { action } from "../../server-lib/action";
import {
  loadReportTarget,
  resolveContentReport,
} from "../../server-lib/content-report";
import { NOT_FOUND_ERROR, REPORT_SELF_ERROR } from "../../server-lib/errors";
import { isModerator } from "../../server-lib/moderation";
import { idSchema } from "../../server-lib/schema";
import { ctxDb } from "./_shared";

/**
 * Report a message, post, comment, note or account. The reporter must be able
 * to see the target. A repeat report of the same item is a quiet success.
 */
export const reportContentHandler = action(
  {
    schema: z.object({
      kind: z.enum(CONTENT_REPORT_KINDS),
      id: idSchema,
      reason: z.enum(CONTENT_REPORT_REASONS),
    }),
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `report:${user.id}` },
  },
  async ({ kind, id, reason }, { user, c }) => {
    const db = ctxDb(c);
    const target = await loadReportTarget(db, user.id, kind, id);
    if (!target) return { error: NOT_FOUND_ERROR };
    if (target === "self") return { error: REPORT_SELF_ERROR };

    // The unique index on (reporter, kind, target) makes a repeat a no-op.
    await db
      .insert(contentReportTable)
      .values({
        kind,
        targetId: id,
        reporterId: user.id,
        reportedId: target.reportedId,
        reason,
        snapshot: await aesEncrypt(JSON.stringify(target.snapshot)),
      })
      .onConflictDoNothing();

    return { success: true as const };
  },
);

/**
 * The receiver blocks whoever sent a message and deletes it. A message from a
 * signed-out sender has no account to block. The response is the same either
 * way, so it never tells the receiver which it was.
 */
export const blockMessageSenderHandler = action(
  {
    schema: z.object({ messageId: idSchema }),
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `block:${user.id}` },
  },
  async ({ messageId }, { user, c }) => {
    const db = ctxDb(c);
    const ownMessage = and(
      eq(messageTable.id, messageId),
      eq(messageTable.receiverId, user.id),
    );
    // One batch, the same two statements whoever sent it: record a hidden
    // block for the sender when there is one, then the delete
    // deleteMessageAction runs. Never a user_block (see
    // message-sender-block.ts for why), and no read of the sender, so neither
    // the response nor its timing says whether the sender was signed in.
    const [, deleted] = await db.batch([
      db
        .insert(messageSenderBlockTable)
        .select(
          db
            .select({
              receiverId: messageTable.receiverId,
              senderId: sql<string>`${messageTable.senderId}`.as("sender_id"),
              createdAt: sql<Date>`unixepoch()`.as("created_at"),
            })
            .from(messageTable)
            .where(
              and(
                ownMessage,
                isNotNull(messageTable.senderId),
                ne(messageTable.senderId, user.id),
              ),
            ),
        )
        .onConflictDoNothing(),
      db
        .delete(messageTable)
        .where(ownMessage)
        .returning({ id: messageTable.id }),
    ]);
    if (deleted.length === 0) return { error: NOT_FOUND_ERROR };
    return { success: true as const };
  },
);

/** Moderator: close a content report. A ban goes through banUserAction
 *  first; this only records the outcome. */
export const resolveContentReportHandler = action(
  {
    schema: z.object({
      id: idSchema,
      resolution: z.enum(["dismissed", "actioned"]),
    }),
    auth: "user",
    rateLimit: {
      name: "write",
      key: ({ session }) => `content-report:${session.userId}`,
    },
  },
  async ({ id, resolution }, { user, c }) => {
    // Same generic answer for non-moderators and missing reports.
    if (!isModerator(user, c.env.MODERATOR_USERS)) {
      return { error: NOT_FOUND_ERROR };
    }
    const done = await resolveContentReport(ctxDb(c), id, user.id, resolution);
    return done ? { success: true as const } : { error: NOT_FOUND_ERROR };
  },
);
