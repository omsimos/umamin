import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";

import { userTable } from "./user";

export type ContentReportKind =
  | "message"
  | "post"
  | "comment"
  | "note"
  | "user";

export type ContentReportReason =
  | "harassment"
  | "sexual"
  | "minor_safety"
  | "spam"
  | "other";

export type ContentReportResolution = "dismissed" | "actioned";

// A report about anything outside DMs (those live in dm_report). target_id is
// a soft ref into message, post, post_comment, note or user by kind, so a
// report survives the content being deleted. The snapshot is built on the
// server at report time and is what a moderator reads, because an anonymous
// message may be gone by the time anyone looks.
export const contentReportTable = sqliteTable(
  "content_report",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    kind: text("kind").$type<ContentReportKind>().notNull(),
    targetId: text("target_id").notNull(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    // The account behind the content, when there is one. Never sent to the
    // reporter: for an anonymous message it would reveal the sender. SET NULL so
    // deleting an account can't erase a report about it.
    reportedId: text("reported_id").references(() => userTable.id, {
      onDelete: "set null",
    }),
    reason: text("reason").$type<ContentReportReason>().notNull(),
    // AES-encrypted JSON of the reported content.
    snapshot: text("snapshot").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    resolvedById: text("resolved_by_id"),
    resolution: text("resolution").$type<ContentReportResolution>(),
  },
  (t) => [
    // One report per person per item, so a repeat tap is a no-op.
    uniqueIndex("content_report_reporter_target_uidx").on(
      t.reporterId,
      t.kind,
      t.targetId,
    ),
    // The moderator queue: open reports, oldest first.
    index("content_report_open_idx")
      .on(t.createdAt)
      .where(sql`${t.resolvedAt} IS NULL`),
    // Account-delete FK sweeps.
    index("content_report_reported_idx").on(t.reportedId),
  ],
);

export type SelectContentReport = typeof contentReportTable.$inferSelect;
export type InsertContentReport = typeof contentReportTable.$inferInsert;
