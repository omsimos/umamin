import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Expo push tickets still waiting for their receipt. Expo answers a send with
// a ticket at once, but it can report a dead device later, in a receipt that
// is ready about 15 minutes after the send and kept for about 24 hours. The
// `*/5` cron fetches receipts for rows past the first mark, prunes the devices
// they report dead, and deletes the rows, along with any past the second mark.
//
// `token` is a soft reference to push_device.token, not a foreign key: the
// device may be gone or re-registered by the time the receipt comes back,
// and the cron only prunes a device that was last registered before the send.
export const pushTicketTable = sqliteTable(
  "push_ticket",
  {
    // The ticket id Expo returned, which is also the receipt id.
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    // The cron reads the oldest rows past the receipt delay and sweeps the
    // ones past retention, both ranges on created_at.
    index("push_ticket_created_idx").on(t.createdAt),
  ],
);

export type SelectPushTicket = typeof pushTicketTable.$inferSelect;
export type InsertPushTicket = typeof pushTicketTable.$inferInsert;
