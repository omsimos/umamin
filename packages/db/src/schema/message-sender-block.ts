import { sql } from "drizzle-orm";
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

import { userTable } from "./user";

// "Block sender" on an anonymous message. Kept apart from user_block on
// purpose: a user_block row shows up in the blocker's Blocked accounts list,
// flips the profile's blocked state and removes follows, and any of those
// would reveal who sent the message. This row does one thing: the sender's
// anonymous messages and thread replies to this receiver are dropped
// silently. No read ever returns sender_id to the receiver.
export const messageSenderBlockTable = sqliteTable(
  "message_sender_block",
  {
    receiverId: text("receiver_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  // The send path looks up (receiver, sender), which this key serves.
  (t) => [primaryKey({ columns: [t.receiverId, t.senderId] })],
);
