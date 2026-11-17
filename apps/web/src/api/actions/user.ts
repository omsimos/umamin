import {
  accountTable,
  sessionTable,
  userBlockTable,
  userFollowTable,
  userMuteTable,
  userTable,
} from "@umamin/db/schema/user";
import { aesDecrypt } from "@umamin/encryption";
import { and, eq, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type MusicAttachment, parseMusicUrl } from "../../lib/music";
import { publicImageUrl } from "../../lib/post-images";
import { generalSettingsSchema, passwordFormSchema } from "../../lib/types";
import { action } from "../../server-lib/action";
import { appleClientConfig, revokeAppleTokens } from "../../server-lib/apple";
import { hash, verify } from "../../server-lib/argon2";
import { PREV_CHANGED } from "../../server-lib/batch";
import { sanitizeBlockedWords } from "../../server-lib/blocked-words";
import { formatContent } from "../../server-lib/content";
import { getCurrentUserData, getUserProfileData } from "../../server-lib/data";
import type { Db } from "../../server-lib/db";
import { revokeDmSockets, severDm } from "../../server-lib/dm/lifecycle";
import {
  APPLE_LAST_LOGIN_METHOD_ERROR,
  formatErrorChain,
  isUniqueConstraintViolation,
  LAST_LOGIN_METHOD_ERROR,
  USER_NOT_FOUND_ERROR,
  USERNAME_TAKEN_ERROR,
} from "../../server-lib/errors";
import { extractClientIp } from "../../server-lib/ip";
import {
  LINKED_ACCOUNT_ID_PATTERN,
  linkedAccountId,
} from "../../server-lib/linked-account";
import { isReservedModeratorName } from "../../server-lib/moderation";
import { fetchMusicMeta } from "../../server-lib/music-meta";
import { MAX_MUTES } from "../../server-lib/mutes";
import {
  AURA_POINTS,
  auraAwardStatement,
  auraReverseStatement,
  reverseAura,
} from "../../server-lib/points";
import { captureRequestException } from "../../server-lib/posthog";
import { createR2 } from "../../server-lib/r2";
import { idSchema } from "../../server-lib/schema";
import {
  clearSessionCache,
  createSession,
  generateSessionToken,
} from "../../server-lib/session";
import { setSessionCookie } from "../../server-lib/session-cookie";
import { restoreStreak } from "../../server-lib/streak";
import { type AppContext, ctxDb, defer, notifyLater } from "./_shared";

// Set the photo and return the value it replaced, read in the same transaction
// so R2 cleanup targets the object that actually became unreachable.
async function swapUserImageUrl(
  db: Db,
  userId: string,
  imageUrl: string | null,
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ imageUrl: userTable.imageUrl })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    await tx
      .update(userTable)
      .set({ imageUrl })
      .where(eq(userTable.id, userId));

    return row?.imageUrl ?? null;
  });
}

async function swapUserBannerUrl(
  db: Db,
  userId: string,
  bannerImageUrl: string | null,
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ bannerImageUrl: userTable.bannerImageUrl })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    await tx
      .update(userTable)
      .set({ bannerImageUrl })
      .where(eq(userTable.id, userId));

    return row?.bannerImageUrl ?? null;
  });
}

export const getCurrentUserHandler = action({}, (_input, { session, c }) =>
  getCurrentUserData(ctxDb(c), session.userId, c.env.MODERATOR_USERS),
);

// Plain read embedded in the action file — session optional (viewer overlay).
export const getUserProfileHandler = action(
  {
    schema: z.object({ username: z.string().min(1).max(64) }),
    auth: "none",
    // Anonymous, uncached, Turso-backed: share the GET routes' per-IP budget.
    rateLimit: {
      name: "read",
      key: ({ c }) => `read:${extractClientIp((n) => c.req.header(n))}`,
    },
  },
  async ({ username }, { session, c }) => {
    try {
      return await getUserProfileData(ctxDb(c), username, session?.userId);
    } catch (err) {
      console.error("Error fetching user profile:", formatErrorChain(err));
      captureRequestException(c, err, {
        distinctId: session?.userId,
        properties: { action: "getUserProfile" },
      });
      return null;
    }
  },
);

export const generalSettingsHandler = action(
  {
    schema: generalSettingsSchema,
    rateLimit: {
      name: "write",
      key: ({ session }) => `settings:${session.userId}`,
    },
    onError: (err) =>
      isUniqueConstraintViolation(err, "user.username")
        ? { error: USERNAME_TAKEN_ERROR }
        : undefined,
  },
  async (data, { session, user, c }) => {
    const normalized = {
      ...data,
      bio: formatContent(data.bio ?? ""),
      question: formatContent(data.question),
      displayName: data.displayName?.trim() ?? null,
      username: data.username?.trim().toLowerCase(),
    };

    if (
      normalized.username &&
      normalized.username !== user?.username &&
      isReservedModeratorName(normalized.username, c.env.MODERATOR_USERS)
    ) {
      return { error: USERNAME_TAKEN_ERROR };
    }

    await ctxDb(c)
      .update(userTable)
      .set(normalized)
      .where(eq(userTable.id, session.userId));

    return { success: true, user: normalized };
  },
);

const profileMusicSchema = z
  .object({
    musicUrl: z.string().trim().max(2048).optional(),
  })
  .refine((v) => !v.musicUrl || parseMusicUrl(v.musicUrl) !== null, {
    error: "That doesn't look like a supported song link.",
  });

export const updateProfileMusicHandler = action(
  {
    schema: profileMusicSchema,
    auth: "user",
    invalidInput: (error) => error.issues[0].message,
    rateLimit: {
      name: "write",
      key: ({ user }) => `profilemusic:${user.id}`,
    },
    errorMessage: "Failed to update profile song",
  },
  async ({ musicUrl }, { user, c }) => {
    const ref = musicUrl ? parseMusicUrl(musicUrl) : null;
    const { title, thumbnail } = ref
      ? await fetchMusicMeta(ref)
      : { title: null, thumbnail: null };

    await ctxDb(c)
      .update(userTable)
      .set({
        musicProvider: ref?.provider ?? null,
        musicId: ref?.id ?? null,
        musicTitle: title,
        musicThumbnail: thumbnail,
      })
      .where(eq(userTable.id, user.id));

    const music: MusicAttachment | null = ref
      ? { provider: ref.provider, id: ref.id, title, thumbnail }
      : null;

    return { success: true, music };
  },
);

export const updatePasswordHandler = action(
  {
    schema: passwordFormSchema,
    auth: "user",
    rateLimit: { name: "auth", key: ({ user }) => `pwd:${user.id}` },
  },
  async ({ currentPassword, newPassword }, { user, c }) => {
    const db = ctxDb(c);

    // Read the hash fresh: the session's user row can be up to 12s stale, which
    // would accept the OLD password right after a change.
    const [live] = await db
      .select({ passwordHash: userTable.passwordHash })
      .from(userTable)
      .where(eq(userTable.id, user.id))
      .limit(1);

    if (live?.passwordHash) {
      if (!currentPassword || currentPassword.length === 0) {
        return { error: "Current password is required" };
      }
      const validPassword = await verify(live.passwordHash, currentPassword);
      if (!validPassword) {
        return { error: "Incorrect password" };
      }
    }

    const passwordHash = await hash(newPassword);
    const token = generateSessionToken();

    // One transaction: the new hash, the revocation of every other device, and
    // this device's replacement session land together or not at all — a
    // half-applied change must never leave old tokens valid.
    const newSession = await db.transaction(async (tx) => {
      await tx
        .update(userTable)
        .set({ passwordHash })
        .where(eq(userTable.id, user.id));
      await tx.delete(sessionTable).where(eq(sessionTable.userId, user.id));
      return createSession(tx, token, user.id);
    });
    clearSessionCache();
    // The native app holds its token itself and sent it as a bearer header,
    // so it gets the replacement in the body. A cookie would only sit in the
    // app's HTTP cookie jar as a second copy of the credential.
    const bearer = (await c.var.getSession()).source === "bearer";
    if (!bearer) setSessionCookie(c, token, new Date(newSession.expiresAt));
    // Revoked sessions don't close sockets that are already open.
    defer(c)(
      revokeDmSockets(db, c.env, user.id).catch((err) =>
        captureRequestException(c, err, {
          properties: { action: "password-dm" },
        }),
      ),
    );

    return bearer
      ? { success: true, token, expiresAt: newSession.expiresAt }
      : { success: true };
  },
);

// Unlinks a Google or Apple account. The route keeps its Google name because
// the website calls it. The linkId alone names the row, whatever its provider.
export const unlinkGoogleAccountHandler = action(
  {
    // The row is named by its linkId, scoped to the caller. The provider's
    // subject id never reaches the client (see LinkedAccount in lib/types).
    schema: z.object({
      linkId: z.string().regex(LINKED_ACCOUNT_ID_PATTERN),
    }),
    auth: "user",
    rateLimit: { name: "auth", key: ({ user }) => `unlink:${user.id}` },
  },
  async ({ linkId }, { session, user, c }) => {
    const db = ctxDb(c);
    // A profile has a handful of linked rows at most, so match in memory.
    const linked = await db
      .select({
        providerId: accountTable.providerId,
        providerUserId: accountTable.providerUserId,
        refreshToken: accountTable.refreshToken,
      })
      .from(accountTable)
      .where(eq(accountTable.userId, user.id));
    let match: (typeof linked)[number] | undefined;
    for (const row of linked) {
      if ((await linkedAccountId(row.providerUserId)) === linkId) match = row;
    }
    // Already gone (another tab, a stale page): nothing to do.
    if (!match) return { success: true };
    const { providerId, providerUserId } = match;

    const thisRow = and(
      eq(accountTable.userId, user.id),
      eq(accountTable.providerId, providerId),
      eq(accountTable.providerUserId, providerUserId),
    );

    // One batch: the row goes only while another way to sign in remains,
    // and the other devices are signed out only if it went.
    const [removed] = await db.batch([
      db
        .delete(accountTable)
        .where(
          and(
            thisRow,
            sql`(
              EXISTS (
                SELECT 1 FROM "user" u
                WHERE u.id = ${user.id} AND u.password_hash IS NOT NULL
              )
              OR EXISTS (
                SELECT 1 FROM oauth_account other
                WHERE other.user_id = ${user.id}
                  AND NOT (
                    other.provider_id = ${providerId}
                    AND other.provider_user_id = ${providerUserId}
                  )
              )
            )`,
          ),
        )
        .returning({ email: accountTable.email }),
      db
        .delete(sessionTable)
        .where(
          and(
            eq(sessionTable.userId, user.id),
            ne(sessionTable.id, session.id),
            PREV_CHANGED,
          ),
        ),
    ]);

    if (removed.length === 0) {
      const [still] = await db
        .select({ email: accountTable.email })
        .from(accountTable)
        .where(thisRow)
        .limit(1);
      if (!still) return { success: true };
      return {
        error:
          providerId === "apple"
            ? APPLE_LAST_LOGIN_METHOD_ERROR
            : LAST_LOGIN_METHOD_ERROR,
      };
    }

    clearSessionCache();
    // Revoked sessions don't close sockets that are already open.
    defer(c)(
      revokeDmSockets(db, c.env, user.id).catch((err) =>
        captureRequestException(c, err, {
          properties: { action: `unlink-${providerId}-dm` },
        }),
      ),
    );

    // Apple asks apps to revoke the token when someone disconnects Sign in
    // with Apple, so the app leaves their Apple ID's list of connected apps.
    // Best-effort: the row is already gone.
    if (providerId === "apple" && match.refreshToken) {
      const reportRevoke = (err: unknown) =>
        captureRequestException(c, err, {
          properties: { action: "unlink-apple-revoke" },
        });
      const apple = appleClientConfig(c.env);
      const refreshToken = match.refreshToken;
      if (apple) {
        defer(c)(
          aesDecrypt(refreshToken)
            .then((token) => revokeAppleTokens(apple, [token]))
            .catch(reportRevoke),
        );
      } else {
        reportRevoke(new Error("Apple sign-in is not configured"));
      }
    }

    return { success: true };
  },
);

export const followUserHandler = action(
  {
    schema: z.object({ userId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `follow:${session.userId}`,
    },
  },
  async ({ userId }, { session, user, c }) => {
    const db = ctxDb(c);
    if (session.userId === userId) {
      return { error: "You cannot follow yourself." };
    }

    // Independent reads: one round trip instead of two.
    const [[target], [blockExists]] = await Promise.all([
      db
        .select({ id: userTable.id, username: userTable.username })
        .from(userTable)
        .where(eq(userTable.id, userId))
        .limit(1),
      db
        .select({ id: userBlockTable.id })
        .from(userBlockTable)
        .where(
          or(
            and(
              eq(userBlockTable.blockerId, session.userId),
              eq(userBlockTable.blockedId, userId),
            ),
            and(
              eq(userBlockTable.blockerId, userId),
              eq(userBlockTable.blockedId, session.userId),
            ),
          ),
        )
        .limit(1),
    ]);

    if (!target) {
      return { error: "User not found." };
    }

    if (blockExists) {
      return { error: "You can't follow this user." };
    }

    // One round trip instead of five (BEGIN+insert, two counters, award,
    // COMMIT): each statement gates on PREV_CHANGED, so the counters move only
    // when the follow row was really inserted and the award only after the
    // target's counter landed. Nothing may sit between these statements.
    const award = auraAwardStatement(
      db,
      {
        beneficiary: { userId },
        actorId: session.userId,
        actorCreatedAt: user?.createdAt,
        delta: AURA_POINTS.follow,
      },
      PREV_CHANGED,
    );
    const statements = [
      db
        .insert(userFollowTable)
        .values({ followerId: session.userId, followingId: userId })
        .onConflictDoNothing()
        .returning({ id: userFollowTable.id }),
      db
        .update(userTable)
        .set({ followingCount: sql`${userTable.followingCount} + 1` })
        .where(and(eq(userTable.id, session.userId), PREV_CHANGED)),
      db
        .update(userTable)
        .set({ followerCount: sql`${userTable.followerCount} + 1` })
        .where(and(eq(userTable.id, userId), PREV_CHANGED)),
    ] as const;

    const [inserted] = award
      ? await db.batch([...statements, award])
      : await db.batch(statements);

    if (inserted.length === 0) {
      return { success: true, alreadyFollowing: true } as const;
    }

    notifyLater(c, db, {
      recipientId: userId,
      type: "follow",
      actorId: session.userId,
      blockChecked: true,
    });

    return { success: true } as const;
  },
);

export const unfollowUserHandler = action(
  {
    schema: z.object({ userId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `follow:${session.userId}`,
    },
  },
  async ({ userId }, { session, user, c }) => {
    const db = ctxDb(c);
    if (session.userId === userId) {
      return { error: "You cannot unfollow yourself." };
    }

    const [target] = await db
      .select({ id: userTable.id, username: userTable.username })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    if (!target) {
      return { error: "User not found." };
    }

    const reverse = auraReverseStatement(
      db,
      {
        beneficiary: { userId },
        actorId: session.userId,
        actorCreatedAt: user?.createdAt,
        delta: AURA_POINTS.follow,
      },
      PREV_CHANGED,
    );
    const statements = [
      db
        .delete(userFollowTable)
        .where(
          and(
            eq(userFollowTable.followerId, session.userId),
            eq(userFollowTable.followingId, userId),
          ),
        )
        .returning({ id: userFollowTable.id }),
      db
        .update(userTable)
        .set({
          followingCount: sql`CASE WHEN ${userTable.followingCount} > 0 THEN ${userTable.followingCount} - 1 ELSE 0 END`,
        })
        .where(and(eq(userTable.id, session.userId), PREV_CHANGED)),
      db
        .update(userTable)
        .set({
          followerCount: sql`CASE WHEN ${userTable.followerCount} > 0 THEN ${userTable.followerCount} - 1 ELSE 0 END`,
        })
        .where(and(eq(userTable.id, userId), PREV_CHANGED)),
    ] as const;

    const [removed] = reverse
      ? await db.batch([...statements, reverse])
      : await db.batch(statements);

    if (removed.length === 0) {
      return { success: true, alreadyRemoved: true } as const;
    }

    defer(c)(severDm(c.env, session.userId, userId, "unfollow"));
    return { success: true } as const;
  },
);

export const blockUserHandler = action(
  {
    schema: z.object({ userId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `block:${session.userId}`,
    },
  },
  async ({ userId }, { session, user, c }) => {
    const db = ctxDb(c);
    if (session.userId === userId) {
      return { error: "You cannot block yourself." };
    }

    const [target] = await db
      .select({
        id: userTable.id,
        username: userTable.username,
        createdAt: userTable.createdAt,
      })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    if (!target) {
      return { error: "User not found." };
    }

    return blockUser(
      c,
      db,
      { id: session.userId, createdAt: user?.createdAt },
      target,
    );
  },
);

/**
 * Inserts the block and undoes follows both ways, with their counts and aura,
 * then severs any DM between the two. Shared by blockUserAction and
 * blockMessageSenderAction. The caller has checked the target exists and is
 * not the blocker.
 */
export async function blockUser(
  c: AppContext,
  db: Db,
  blocker: { id: string; createdAt: Date | null | undefined },
  target: { id: string; createdAt: Date },
) {
  const result = await db.transaction(async (tx) => {
    const insertedBlock = await tx
      .insert(userBlockTable)
      .values({ blockerId: blocker.id, blockedId: target.id })
      .onConflictDoNothing()
      .returning({ id: userBlockTable.id });

    if (insertedBlock.length === 0) {
      return { success: true, alreadyBlocked: true };
    }

    const removedOutgoing = await tx
      .delete(userFollowTable)
      .where(
        and(
          eq(userFollowTable.followerId, blocker.id),
          eq(userFollowTable.followingId, target.id),
        ),
      )
      .returning({ id: userFollowTable.id });

    if (removedOutgoing.length > 0) {
      await tx
        .update(userTable)
        .set({
          followingCount: sql`CASE WHEN ${userTable.followingCount} > 0 THEN ${userTable.followingCount} - 1 ELSE 0 END`,
        })
        .where(eq(userTable.id, blocker.id));

      await tx
        .update(userTable)
        .set({
          followerCount: sql`CASE WHEN ${userTable.followerCount} > 0 THEN ${userTable.followerCount} - 1 ELSE 0 END`,
        })
        .where(eq(userTable.id, target.id));

      await reverseAura(tx, {
        beneficiaryId: target.id,
        actorId: blocker.id,
        actorCreatedAt: blocker.createdAt,
        delta: AURA_POINTS.follow,
      });
    }

    const removedIncoming = await tx
      .delete(userFollowTable)
      .where(
        and(
          eq(userFollowTable.followerId, target.id),
          eq(userFollowTable.followingId, blocker.id),
        ),
      )
      .returning({ id: userFollowTable.id });

    if (removedIncoming.length > 0) {
      await tx
        .update(userTable)
        .set({
          followingCount: sql`CASE WHEN ${userTable.followingCount} > 0 THEN ${userTable.followingCount} - 1 ELSE 0 END`,
        })
        .where(eq(userTable.id, target.id));

      await tx
        .update(userTable)
        .set({
          followerCount: sql`CASE WHEN ${userTable.followerCount} > 0 THEN ${userTable.followerCount} - 1 ELSE 0 END`,
        })
        .where(eq(userTable.id, blocker.id));

      await reverseAura(tx, {
        beneficiaryId: blocker.id,
        actorId: target.id,
        actorCreatedAt: target.createdAt,
        delta: AURA_POINTS.follow,
      });
    }

    return { success: true };
  });

  if (!("alreadyBlocked" in result)) {
    defer(c)(severDm(c.env, blocker.id, target.id, "block"));
  }
  return result;
}

export const unblockUserHandler = action(
  {
    schema: z.object({ userId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `block:${session.userId}`,
    },
  },
  async ({ userId }, { session, c }) => {
    const db = ctxDb(c);
    if (session.userId === userId) {
      return { error: "You cannot unblock yourself." };
    }

    const [target] = await db
      .select({ id: userTable.id, username: userTable.username })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    if (!target) {
      return { error: "User not found." };
    }

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: userBlockTable.id })
        .from(userBlockTable)
        .where(
          and(
            eq(userBlockTable.blockerId, session.userId),
            eq(userBlockTable.blockedId, userId),
          ),
        )
        .limit(1);

      if (!existing) {
        return { success: true, alreadyRemoved: true };
      }

      await tx
        .delete(userBlockTable)
        .where(
          and(
            eq(userBlockTable.blockerId, session.userId),
            eq(userBlockTable.blockedId, userId),
          ),
        );

      return { success: true };
    });
  },
);

export const muteUserHandler = action(
  {
    schema: z.object({ userId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `mute:${session.userId}`,
    },
  },
  async ({ userId }, { session, c }) => {
    const db = ctxDb(c);
    if (session.userId === userId) {
      return { error: "You cannot mute yourself." };
    }

    const [[target], [muteCount]] = await Promise.all([
      db
        .select({ id: userTable.id })
        .from(userTable)
        .where(eq(userTable.id, userId))
        .limit(1),
      db
        .select({ count: sql<number>`count(*)` })
        .from(userMuteTable)
        .where(eq(userMuteTable.muterId, session.userId)),
    ]);

    if (!target) {
      return { error: "User not found." };
    }

    if ((muteCount?.count ?? 0) >= MAX_MUTES) {
      return {
        error: `You can mute up to ${MAX_MUTES} accounts. Unmute someone first.`,
      };
    }

    await db
      .insert(userMuteTable)
      .values({ muterId: session.userId, mutedId: userId })
      .onConflictDoNothing();

    return { success: true };
  },
);

export const unmuteUserHandler = action(
  {
    schema: z.object({ userId: idSchema }),
    rateLimit: {
      name: "write",
      key: ({ session }) => `mute:${session.userId}`,
    },
  },
  async ({ userId }, { session, c }) => {
    await ctxDb(c)
      .delete(userMuteTable)
      .where(
        and(
          eq(userMuteTable.muterId, session.userId),
          eq(userMuteTable.mutedId, userId),
        ),
      );

    return { success: true };
  },
);

export const toggleQuietModeHandler = action(
  {
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `quiet:${user.id}` },
  },
  async (_input, { user, c }) => {
    // Flip in SQL, not from the session's user row: that row is served from a
    // 12s in-isolate cache, so two taps inside the window would both compute
    // the same "next" value and leave quiet mode stuck.
    const [row] = await ctxDb(c)
      .update(userTable)
      .set({ quietMode: sql`NOT ${userTable.quietMode}` })
      .where(eq(userTable.id, user.id))
      .returning({ quietMode: userTable.quietMode });

    return { quietMode: row?.quietMode ?? !user.quietMode };
  },
);

// Same SQL flip as quiet mode, for the same stale-session-row reason.
export const toggleHideDramaHandler = action(
  {
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `hidedrama:${user.id}` },
  },
  async (_input, { user, c }) => {
    const [row] = await ctxDb(c)
      .update(userTable)
      .set({ hideDrama: sql`NOT ${userTable.hideDrama}` })
      .where(eq(userTable.id, user.id))
      .returning({ hideDrama: userTable.hideDrama });

    return { hideDrama: row?.hideDrama ?? !user.hideDrama };
  },
);

export const toggleLeaderboardHiddenHandler = action(
  {
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `leaderboard:${user.id}` },
  },
  async (_input, { user, c }) => {
    const [row] = await ctxDb(c)
      .update(userTable)
      .set({ leaderboardHidden: sql`NOT ${userTable.leaderboardHidden}` })
      .where(eq(userTable.id, user.id))
      .returning({ leaderboardHidden: userTable.leaderboardHidden });

    if (!row) return { error: USER_NOT_FOUND_ERROR };
    return { leaderboardHidden: row.leaderboardHidden };
  },
);

export const restoreStreakHandler = action(
  {
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `streak:${user.id}` },
  },
  async (_input, { user, c }) => {
    const restored = await restoreStreak(ctxDb(c), user.id);
    if (!restored) return { error: "This streak can't be restored anymore." };
    return { streakRestore: restored };
  },
);

export const toggleMessageFilterHandler = action(
  {
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `msgfilter:${user.id}` },
  },
  async (_input, { user, c }) => {
    const [row] = await ctxDb(c)
      .update(userTable)
      .set({ messageFilter: sql`NOT ${userTable.messageFilter}` })
      .where(eq(userTable.id, user.id))
      .returning({ messageFilter: userTable.messageFilter });

    return { messageFilter: row?.messageFilter ?? !user.messageFilter };
  },
);

const blockedWordsSchema = z.object({
  words: z.array(z.string().max(200)).max(200),
});

export const updateBlockedWordsHandler = action(
  {
    schema: blockedWordsSchema,
    auth: "user",
    rateLimit: {
      name: "write",
      key: ({ user }) => `blockedwords:${user.id}`,
    },
  },
  async ({ words }, { user, c }) => {
    const blockedWords = sanitizeBlockedWords(words);

    await ctxDb(c)
      .update(userTable)
      .set({ blockedWords })
      .where(eq(userTable.id, user.id));

    return { success: true, blockedWords };
  },
);

export const removeProfilePhotoHandler = action(
  {
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `avatarrm:${user.id}` },
  },
  async (_input, { user, c }) => {
    const db = ctxDb(c);
    const previousImageUrl = await swapUserImageUrl(db, user.id, null);

    // No-ops on a Google URL left over from an older signup — only our own
    // avatars/ objects are deletable.
    const r2 = createR2(c.env);
    if (r2) await r2.deleteR2Avatar(previousImageUrl);

    return { success: true };
  },
);

const profilePhotoSchema = z.object({ key: z.string().min(1).max(200) });

export const updateProfilePhotoHandler = action(
  {
    schema: profilePhotoSchema,
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `avatarup:${user.id}` },
  },
  async ({ key }, { user, c }) => {
    const db = ctxDb(c);
    const r2 = createR2(c.env);
    if (!r2) {
      return { error: "Photo uploads aren't available right now." };
    }

    const finalKey = await r2.claimStagedAvatar(user.id, key);
    if (!finalKey) {
      return { error: "Couldn't apply this photo. Please try again." };
    }

    const imageUrl = publicImageUrl(c.env.R2_PUBLIC_URL, finalKey);
    let previousImageUrl: string | null;

    try {
      previousImageUrl = await swapUserImageUrl(db, user.id, imageUrl);
    } catch (err) {
      await r2.deleteR2Avatar(imageUrl);
      throw err;
    }

    await r2.deleteR2Avatar(previousImageUrl);

    return { success: true, imageUrl };
  },
);

const profileBannerSchema = z.object({ key: z.string().min(1).max(200) });

export const updateProfileBannerHandler = action(
  {
    schema: profileBannerSchema,
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `bannerup:${user.id}` },
  },
  async ({ key }, { user, c }) => {
    const db = ctxDb(c);
    const r2 = createR2(c.env);
    if (!r2) {
      return { error: "Banner uploads aren't available right now." };
    }

    const finalKey = await r2.claimStagedBanner(user.id, key);
    if (!finalKey) {
      return { error: "Couldn't apply this banner. Please try again." };
    }

    const bannerImageUrl = publicImageUrl(c.env.R2_PUBLIC_URL, finalKey);
    let previousBannerUrl: string | null;

    try {
      previousBannerUrl = await swapUserBannerUrl(db, user.id, bannerImageUrl);
    } catch (err) {
      await r2.deleteR2Banner(bannerImageUrl);
      throw err;
    }

    await r2.deleteR2Banner(previousBannerUrl);

    return { success: true, bannerImageUrl };
  },
);

export const removeProfileBannerHandler = action(
  {
    auth: "user",
    rateLimit: { name: "write", key: ({ user }) => `bannerup:${user.id}` },
  },
  async (_input, { user, c }) => {
    const db = ctxDb(c);
    const previousBannerUrl = await swapUserBannerUrl(db, user.id, null);

    const r2 = createR2(c.env);
    if (r2) await r2.deleteR2Banner(previousBannerUrl);

    return { success: true };
  },
);
