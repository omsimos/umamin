import type {
  ContentReportItem,
  ContentReportKind,
  ContentReportResolution,
  ContentReportSnapshot,
  ContentReportsPage,
} from "@umamin/contracts/report";
import { contentReportTable } from "@umamin/db/schema/content-report";
import { messageTable } from "@umamin/db/schema/message";
import { noteTable } from "@umamin/db/schema/note";
import { postCommentTable, postTable } from "@umamin/db/schema/post";
import { userTable } from "@umamin/db/schema/user";
import { aesDecrypt } from "@umamin/encryption";
import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { noBlockBetween } from "./blocks";
import { parseCursor } from "./cursor";
import type { Db } from "./db";

// Reports about anything outside DMs (DM reports are in dm/threads.ts). The
// snapshot is built here from the row the reporter can see, never from
// client input, so a report can't put words in someone's mouth.

export type ReportTarget = {
  /** The account behind the content. Stored, never returned to the reporter. */
  reportedId: string | null;
  snapshot: ContentReportSnapshot;
};

const blockedSql = (
  authorColumn: Parameters<typeof noBlockBetween>[0],
  viewerId: string,
) =>
  sql<number>`CASE WHEN ${noBlockBetween(authorColumn, viewerId)} THEN 0 ELSE 1 END`;

async function decryptOrRaw(value: string): Promise<string> {
  try {
    return await aesDecrypt(value);
  } catch {
    // Messages from before encryption at rest are stored as plain text, and
    // the inbox read falls back the same way.
    return value;
  }
}

/**
 * Loads what the reporter can see of the target, under the same rules the
 * reads use: a message only by its receiver; a post, comment or a named note
 * not across a block either way (an anonymous note shows to everyone, so it
 * stays reportable); a user if the account exists. Returns null when the
 * reporter can't see it, and "self" for their own content.
 */
export async function loadReportTarget(
  db: Db,
  viewerId: string,
  kind: ContentReportKind,
  id: string,
): Promise<ReportTarget | "self" | null> {
  switch (kind) {
    case "message": {
      const [row] = await db
        .select({
          question: messageTable.question,
          content: messageTable.content,
          senderId: messageTable.senderId,
        })
        .from(messageTable)
        .where(
          and(eq(messageTable.id, id), eq(messageTable.receiverId, viewerId)),
        )
        .limit(1);
      if (!row) return null;
      // No self check: answering differently when the sender is the viewer
      // would be the only place the API branches on who sent a message.
      return {
        reportedId: row.senderId,
        snapshot: {
          text: await decryptOrRaw(row.content),
          context: row.question,
          author: null,
        },
      };
    }
    case "post": {
      const [row] = await db
        .select({
          content: postTable.content,
          authorId: postTable.authorId,
          username: userTable.username,
          blocked: blockedSql(postTable.authorId, viewerId),
        })
        .from(postTable)
        .innerJoin(userTable, eq(userTable.id, postTable.authorId))
        .where(eq(postTable.id, id))
        .limit(1);
      if (!row || row.blocked === 1) return null;
      if (row.authorId === viewerId) return "self";
      return {
        reportedId: row.authorId,
        snapshot: { text: row.content, context: null, author: row.username },
      };
    }
    case "comment": {
      const [row] = await db
        .select({
          content: postCommentTable.content,
          postId: postCommentTable.postId,
          authorId: postCommentTable.authorId,
          username: userTable.username,
          blocked: blockedSql(postCommentTable.authorId, viewerId),
        })
        .from(postCommentTable)
        .innerJoin(userTable, eq(userTable.id, postCommentTable.authorId))
        .where(eq(postCommentTable.id, id))
        .limit(1);
      if (!row || row.blocked === 1) return null;
      if (row.authorId === viewerId) return "self";
      return {
        reportedId: row.authorId,
        snapshot: {
          text: row.content,
          context: null,
          author: row.username,
          postId: row.postId,
        },
      };
    }
    case "note": {
      const [row] = await db
        .select({
          content: noteTable.content,
          authorId: noteTable.userId,
          isAnonymous: noteTable.isAnonymous,
          username: userTable.username,
          blocked: blockedSql(noteTable.userId, viewerId),
        })
        .from(noteTable)
        .innerJoin(userTable, eq(userTable.id, noteTable.userId))
        .where(eq(noteTable.id, id))
        .limit(1);
      if (!row || (!row.isAnonymous && row.blocked === 1)) return null;
      if (row.authorId === viewerId) return "self";
      return {
        reportedId: row.authorId,
        snapshot: { text: row.content, context: null, author: row.username },
      };
    }
    case "user": {
      const [row] = await db
        .select({
          username: userTable.username,
          displayName: userTable.displayName,
          bio: userTable.bio,
        })
        .from(userTable)
        .where(eq(userTable.id, id))
        .limit(1);
      if (!row) return null;
      if (id === viewerId) return "self";
      return {
        reportedId: id,
        snapshot: {
          text: row.bio,
          context: row.displayName,
          author: row.username,
        },
      };
    }
  }
}

export const CONTENT_REPORTS_PAGE_SIZE = 20;

const EMPTY_SNAPSHOT: ContentReportSnapshot = {
  text: null,
  context: null,
  author: null,
};

/** Open reports, oldest first, on the partial index. */
export async function getOpenContentReports(
  db: Db,
  cursor: string | null,
): Promise<ContentReportsPage> {
  const parsed = parseCursor(cursor);
  const reporter = alias(userTable, "reporter");
  const reported = alias(userTable, "reported");
  const rows = await db
    .select({
      id: contentReportTable.id,
      kind: contentReportTable.kind,
      targetId: contentReportTable.targetId,
      reason: contentReportTable.reason,
      createdAt: contentReportTable.createdAt,
      snapshot: contentReportTable.snapshot,
      reporterId: reporter.id,
      reporterUsername: reporter.username,
      reportedId: reported.id,
      reportedUsername: reported.username,
    })
    .from(contentReportTable)
    .leftJoin(reporter, eq(reporter.id, contentReportTable.reporterId))
    .leftJoin(reported, eq(reported.id, contentReportTable.reportedId))
    .where(
      and(
        isNull(contentReportTable.resolvedAt),
        parsed
          ? or(
              gt(contentReportTable.createdAt, parsed.cursorDate),
              and(
                eq(contentReportTable.createdAt, parsed.cursorDate),
                gt(contentReportTable.id, parsed.cursorId),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(asc(contentReportTable.createdAt), asc(contentReportTable.id))
    .limit(CONTENT_REPORTS_PAGE_SIZE + 1);

  const page = rows.slice(0, CONTENT_REPORTS_PAGE_SIZE);
  const data = await Promise.all(
    page.map(async (r): Promise<ContentReportItem> => ({
      id: r.id,
      kind: r.kind,
      targetId: r.targetId,
      reason: r.reason,
      createdAt: r.createdAt.getTime(),
      reporter:
        r.reporterId && r.reporterUsername
          ? { id: r.reporterId, username: r.reporterUsername }
          : null,
      reported:
        r.reportedId && r.reportedUsername
          ? { id: r.reportedId, username: r.reportedUsername }
          : null,
      snapshot: await readSnapshot(r.snapshot),
    })),
  );
  const last = page[page.length - 1];

  return {
    data,
    nextCursor:
      rows.length > CONTENT_REPORTS_PAGE_SIZE && last
        ? `${last.createdAt.getTime()}.${last.id}`
        : null,
  };
}

async function readSnapshot(stored: string): Promise<ContentReportSnapshot> {
  try {
    return JSON.parse(await aesDecrypt(stored)) as ContentReportSnapshot;
  } catch (err) {
    // One unreadable row (a rotated key) must not hide the rest of the queue.
    console.error("content report snapshot unreadable", err);
    return EMPTY_SNAPSHOT;
  }
}

/** Stamps an open report. False when it was already resolved or is gone. */
export async function resolveContentReport(
  db: Db,
  id: string,
  moderatorId: string,
  resolution: ContentReportResolution,
): Promise<boolean> {
  const rows = await db
    .update(contentReportTable)
    .set({ resolvedAt: new Date(), resolvedById: moderatorId, resolution })
    .where(
      and(eq(contentReportTable.id, id), isNull(contentReportTable.resolvedAt)),
    )
    .returning({ id: contentReportTable.id });
  return rows.length > 0;
}
