import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";
import { messageTable } from "./message";

export const userTable = sqliteTable(
  "user",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    displayName: text("display_name"),
    username: text("username").notNull().unique(),
    passwordHash: text("password_hash"),
    bio: text("bio"),
    imageUrl: text("image_url"),
    bannerImageUrl: text("banner_image_url"),
    quietMode: integer("quiet_mode", { mode: "boolean" })
      .notNull()
      .default(false),
    question: text("question")
      .notNull()
      .default("Send me an anonymous message!"),
    // Owner-private message filter; must never ride a public payload — kept out
    // of publicUserColumns and stripped from PublicUser (see apps/web lib/types.ts toPublicUser).
    blockedWords: text("blocked_words", { mode: "json" }).$type<string[]>(),
    // Owner-private viewing preferences (same exposure rules as blockedWords).
    // hideDrama collapses posts and notes the classifier labels as drama;
    // messageFilter opts the user's inbox into classification.
    hideDrama: integer("hide_drama", { mode: "boolean" })
      .notNull()
      .default(true),
    messageFilter: integer("message_filter", { mode: "boolean" })
      .notNull()
      .default(false),
    // Pinned profile post: soft reference, no FK — an FK to postTable would
    // create a circular schema import (post.ts already references userTable).
    // deletePostAction clears it; a dangling id just renders no pin.
    pinnedPostId: text("pinned_post_id"),
    // Equipped group badge: soft reference, no FK (group.ts already references
    // userTable). Cleared in the same transaction as leave/kick/group-delete;
    // a dangling id just renders no badge.
    equippedGroupId: text("equipped_group_id"),
    followerCount: integer("follower_count").notNull().default(0),
    followingCount: integer("following_count").notNull().default(0),
    // Umamin Pro entitlement horizon — a one-time 6-month purchase (not a
    // subscription). Written ONLY by the payment webhook, which re-derives it
    // from the pro_purchase rows; null or past = not Pro. Read via hasUmaminPro.
    proUntil: integer("pro_until", { mode: "timestamp" }),
    // Pro cosmetic: profile theme token (validated against PRO_THEMES, never
    // arbitrary CSS). The PREFERENCE survives a Pro lapse but the render path
    // re-checks entitlement (equippedGroupId dangling-ref pattern), so it
    // reappears on renewal without re-equipping.
    profileTheme: text("profile_theme"),
    // "Aura": denormalized engagement score, incremented in-transaction with the
    // event that earns it (others liking/commenting/reposting/following you).
    // Cosmetic in v1 (no tiers/unlocks). Maintained like the counters above — a
    // cheap PK point-update, never a COUNT scan (Turso bills per row scanned).
    points: integer("points").notNull().default(0),
    // Push-notification preferences as a bitmask of enabled categories (0 = off,
    // opt-in). v1 ships a single master toggle that sets/clears all current
    // category bits at once; per-category toggles are a later code-only change
    // (no migration). Owner-private — omitted from PublicUser/publicUserColumns,
    // surfaced only on the current-user read. See apps/web lib/push-prefs.ts.
    pushPrefs: integer("push_prefs").notNull().default(0),
    // Watermark for the notification badge: unread = notification rows with
    // updatedAt past this. Mark-all-seen is one user-row write instead of
    // flipping a read flag on N notification rows.
    lastSeenNotificationsAt: integer("last_seen_notifications_at", {
      mode: "timestamp",
    }),
    // Account ban (moderator action). bannedAt null = active; a non-null date
    // locks the account: the user is force-logged-out on ban and rejected at
    // every session resolve + login/OAuth. Lock-only — their existing content
    // stays visible. banReason/bannedBy are moderator-private (stripped from
    // PublicUser, never selected into publicUserColumns). bannedBy is a soft
    // reference (no FK — SQLite ALTER TABLE ADD COLUMN can't carry an FK action,
    // so it would silently degrade to NO ACTION; a dangling id just renders).
    bannedAt: integer("banned_at", { mode: "timestamp" }),
    banReason: text("ban_reason"),
    bannedBy: text("banned_by"),
    // Profile song: an optional track embedded on the user's profile — the same
    // multi-platform attachment as /notes (Spotify/Apple Music/SoundCloud/
    // YouTube). musicId is a canonical, validated token (never a raw URL); title/
    // thumbnail are a best-effort oEmbed cache, re-validated on every read. These
    // raw columns are dropped from PublicUser and resolved into a single lean
    // `music` object on the profile read. See apps/web lib/music.ts.
    musicProvider: text("music_provider"),
    musicId: text("music_id"),
    musicTitle: text("music_title"),
    musicThumbnail: text("music_thumbnail"),
    // Streak: consecutive Manila calendar days on which the user shared a
    // non-anonymous note or published a post. streakDay is the Manila day
    // number of the last counted day; readers derive the live streak from it,
    // so cached payloads expire a broken streak on their own. See apps/web
    // lib/streak.ts.
    streak: integer("streak").notNull().default(0),
    streakBest: integer("streak_best").notNull().default(0),
    streakDay: integer("streak_day"),
    // Owner-private streak restore state. streakBroken is the count a save
    // after a one-day gap just reset to 1; it only means anything while
    // streakDay is today. streakRestoresUsed counts against the Manila month
    // key in streakRestoreMonth, so a new month starts at 0 without a sweep.
    streakBroken: integer("streak_broken").notNull().default(0),
    streakRestoresUsed: integer("streak_restores_used").notNull().default(0),
    streakRestoreMonth: integer("streak_restore_month"),
    // Owner-private opt-out from streak reminder pushes. A column, not a
    // pushPrefs bit: pushPrefs drops to 0 when the last device goes, and the
    // opt-out has to survive that.
    streakPushOff: integer("streak_push_off", { mode: "boolean" })
      .notNull()
      .default(false),
    // Owner-private opt-out from /leaderboard (same exposure rules as
    // blockedWords). Part of the rank indexes' WHERE, so a hidden user costs
    // the leaderboard reads nothing.
    leaderboardHidden: integer("leaderboard_hidden", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" }).$onUpdate(
      () => new Date(),
    ),
  },
  // Group delete + account delete null this soft ref for every wearer; a
  // partial index keeps that sweep on the handful of badge-wearers instead of
  // scanning the whole user table (Turso bills per row scanned).
  (t) => [
    index("user_equipped_group_idx")
      .on(t.equippedGroupId)
      .where(sql`${t.equippedGroupId} IS NOT NULL`),
    // Keeps a "list/sweep banned users" query off a full user scan (Turso bills
    // per row scanned) — only the handful of banned rows are indexed.
    index("user_banned_idx")
      .on(t.bannedAt)
      .where(sql`${t.bannedAt} IS NOT NULL`),
    // /leaderboard top-N and rank counts walk these in order instead of
    // scanning and sorting every user. SQLite only picks a partial index when
    // the query repeats this WHERE; apps/web server-lib/leaderboard.ts keeps
    // the matching predicate.
    index("user_points_rank_idx")
      .on(sql`${t.points} DESC`, t.createdAt)
      .where(sql`banned_at IS NULL AND leaderboard_hidden = 0`),
    index("user_streak_best_rank_idx")
      .on(sql`${t.streakBest} DESC`, t.createdAt)
      .where(sql`banned_at IS NULL AND leaderboard_hidden = 0`),
    // The daily streak push crons look up users by last counted day. Only
    // streaks worth a reminder are indexed; apps/web server-lib/streak-push.ts
    // repeats this WHERE so SQLite picks the index.
    index("user_streak_day_idx")
      .on(t.streakDay)
      .where(sql`streak >= 2 AND push_prefs <> 0`),
  ],
);

export const sessionTable = sqliteTable(
  "session",
  {
    id: text("id").notNull().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [
    // Backs DELETE ... WHERE user_id = ? (password-change session revocation)
    // and the user-delete FK cascade lookup.
    index("session_user_idx").on(t.userId),
    // Backs the nightly expired-session sweep (DELETE WHERE expires_at < now),
    // which would otherwise scan the whole table — Turso bills per row scanned.
    index("session_expires_idx").on(t.expiresAt),
  ],
);

export const sessionRelations = relations(sessionTable, ({ one }) => ({
  user: one(userTable, {
    fields: [sessionTable.userId],
    references: [userTable.id],
  }),
}));

export const accountTable = sqliteTable(
  "oauth_account",
  {
    providerUserId: text("provider_user_id").primaryKey(),
    email: text("email").notNull(),
    picture: text("picture").notNull(),
    userId: text("user_id").notNull(),
    providerId: text("provider_id").notNull(),
    // AES-encrypted provider refresh token. Only Sign in with Apple sets it,
    // because Apple asks apps to revoke it when the account is deleted.
    refreshToken: text("refresh_token"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" }).$onUpdate(
      () => new Date(),
    ),
  },
  (t) => [
    // getCurrentUserData / account deletion look up accounts by userId.
    // (The OAuth sign-in lookup by (providerId, providerUserId) is already a
    // point query served by the providerUserId PRIMARY KEY autoindex, so a
    // separate composite index is redundant.)
    index("oauth_account_user_idx").on(t.userId),
  ],
);

export const accountRelations = relations(accountTable, ({ one }) => ({
  user: one(userTable, {
    fields: [accountTable.userId],
    references: [userTable.id],
  }),
}));

export const userFollowTable = sqliteTable(
  "user_follow",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    followerId: text("follower_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    followingId: text("following_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("user_follow_follower_following_uidx").on(
      t.followerId,
      t.followingId,
    ),
    index("user_follow_follower_created_idx").on(t.followerId, t.createdAt),
    index("user_follow_following_created_idx").on(t.followingId, t.createdAt),
  ],
);

export const userBlockTable = sqliteTable(
  "user_block",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("user_block_blocker_blocked_uidx").on(t.blockerId, t.blockedId),
    index("user_block_blocker_created_idx").on(t.blockerId, t.createdAt),
    index("user_block_blocked_created_idx").on(t.blockedId, t.createdAt),
  ],
);

// One-way and private, unlike user_block: it only hides the muted user's
// content from the muter and never touches follows or delivery.
export const userMuteTable = sqliteTable(
  "user_mute",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    muterId: text("muter_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    mutedId: text("muted_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("user_mute_muter_muted_uidx").on(t.muterId, t.mutedId),
    index("user_mute_muter_created_idx").on(t.muterId, t.createdAt),
    // Backs the ON DELETE CASCADE lookup when a muted account is deleted.
    index("user_mute_muted_idx").on(t.mutedId),
  ],
);

export const userRelations = relations(userTable, ({ many }) => ({
  sentMessages: many(messageTable, { relationName: "sender" }),
  receivedMessages: many(messageTable, { relationName: "receiver" }),
  accounts: many(accountTable),
  followers: many(userFollowTable, { relationName: "followers" }),
  following: many(userFollowTable, { relationName: "following" }),
  blocked: many(userBlockTable, { relationName: "blocked" }),
  blockers: many(userBlockTable, { relationName: "blockers" }),
}));

export const userFollowRelations = relations(userFollowTable, ({ one }) => ({
  follower: one(userTable, {
    fields: [userFollowTable.followerId],
    references: [userTable.id],
    relationName: "following",
  }),
  following: one(userTable, {
    fields: [userFollowTable.followingId],
    references: [userTable.id],
    relationName: "followers",
  }),
}));

export const userBlockRelations = relations(userBlockTable, ({ one }) => ({
  blocker: one(userTable, {
    fields: [userBlockTable.blockerId],
    references: [userTable.id],
    relationName: "blocked",
  }),
  blocked: one(userTable, {
    fields: [userBlockTable.blockedId],
    references: [userTable.id],
    relationName: "blockers",
  }),
}));

export type SelectUser = typeof userTable.$inferSelect;
export type SelectSession = typeof sessionTable.$inferSelect;
export type SelectAccount = typeof accountTable.$inferSelect;
export type SelectUserFollow = typeof userFollowTable.$inferSelect;
export type SelectUserBlock = typeof userBlockTable.$inferSelect;
export type SelectUserMute = typeof userMuteTable.$inferSelect;

export type InsertUser = typeof userTable.$inferInsert;
export type InsertSession = typeof sessionTable.$inferInsert;
export type InsertUserFollow = typeof userFollowTable.$inferInsert;
export type InsertUserBlock = typeof userBlockTable.$inferInsert;
export type InsertUserMute = typeof userMuteTable.$inferInsert;
