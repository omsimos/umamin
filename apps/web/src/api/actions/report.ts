import {
  CONTENT_REPORT_KINDS,
  CONTENT_REPORT_REASONS,
} from "@umamin/contracts/report";
import { contentReportTable } from "@umamin/db/schema/content-report";
import { messageTable } from "@umamin/db/schema/message";
import { userTable } from "@umamin/db/schema/user";
import { aesEncrypt } from "@umamin/encryption";
import { and, eq } from "drizzle-orm";
import * as z from "zod";
import { action } from "../../server-lib/action";
import {
  loadReportTarget,
  resolveContentReport,
} from "../../server-lib/content-report";
import type { Db } from "../../server-lib/db";
import {
  formatErrorChain,
  NOT_FOUND_ERROR,
  REPORT_SELF_ERROR,
} from "../../server-lib/errors";
import { isModerator } from "../../server-lib/moderation";
import { captureRequestException } from "../../server-lib/posthog";
import { idSchema } from "../../server-lib/schema";
import { type AppContext, ctxDb, defer } from "./_shared";
import { blockUser } from "./user";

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
    // The same delete deleteMessageAction runs, returning the sender so the
    // block needs no read of its own.
    const [message] = await db
      .delete(messageTable)
      .where(
        and(
          eq(messageTable.id, messageId),
          eq(messageTable.receiverId, user.id),
        ),
      )
      .returning({ senderId: messageTable.senderId });
    if (!message) return { error: NOT_FOUND_ERROR };

    const senderId = message.senderId;
    if (senderId && senderId !== user.id) {
      // After the response: the block's extra round trips would otherwise
      // make a signed-in sender's response measurably slower.
      defer(c)(
        blockSender(
          c,
          db,
          { id: user.id, createdAt: user.createdAt },
          senderId,
        ),
      );
    }

    return { success: true as const };
  },
);

async function blockSender(
  c: AppContext,
  db: Db,
  blocker: { id: string; createdAt: Date | null | undefined },
  senderId: string,
) {
  try {
    const [sender] = await db
      .select({ id: userTable.id, createdAt: userTable.createdAt })
      .from(userTable)
      .where(eq(userTable.id, senderId))
      .limit(1);
    // A sender who has since deleted their account has nothing to block.
    if (sender) await blockUser(c, db, blocker, sender);
  } catch (err) {
    console.error("block message sender failed", formatErrorChain(err));
    captureRequestException(c, err, { distinctId: blocker.id });
  }
}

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
