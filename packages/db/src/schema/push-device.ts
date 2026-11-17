import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";

import { sessionTable, userTable } from "./user";

export type PushDevicePlatform = "ios" | "android";

// Native app devices, one row per Expo push token. Kept apart from
// push_subscription because a Web Push row needs an endpoint URL and RFC 8291
// keys, and a native token has neither. Like a Web Push endpoint, the token is
// a bearer capability for that user's pushes, so it moves with the device when
// someone signs in to another account.
//
// Each row also names the session that registered it. When that session ends
// (logout, a password change, a ban, the expired-session sweep) the cascade
// drops the device, so a phone whose session was revoked elsewhere stops
// getting the account's pushes without having to call the server.
export const pushDeviceTable = sqliteTable(
  "push_device",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessionTable.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    platform: text("platform").$type<PushDevicePlatform>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    // Re-registering is an upsert on the token, and a token that moved
    // accounts updates its userId in place.
    uniqueIndex("push_device_token_uidx").on(t.token),
    // The send fan-out reads WHERE user_id = ?, and the account-delete cascade.
    index("push_device_user_idx").on(t.userId),
    // The session-delete cascade looks devices up by session.
    index("push_device_session_idx").on(t.sessionId),
  ],
);

export type SelectPushDevice = typeof pushDeviceTable.$inferSelect;
export type InsertPushDevice = typeof pushDeviceTable.$inferInsert;
