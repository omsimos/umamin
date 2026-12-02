import { groupMemberTable, groupTable } from "@umamin/db/schema/group";
import { messageTable } from "@umamin/db/schema/message";
import { noteTable } from "@umamin/db/schema/note";
import type { PostImage } from "@umamin/db/schema/post";
import {
  pollOptionTable,
  pollVoteTable,
  postCommentLikeTable,
  postCommentTable,
  postLikeTable,
  postRepostTable,
  postTable,
} from "@umamin/db/schema/post";
import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { pushSubscriptionTable } from "@umamin/db/schema/push-subscription";
import {
  accountTable,
  sessionTable,
  userFollowTable,
  userTable,
} from "@umamin/db/schema/user";
import { aesDecrypt } from "@umamin/encryption";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";
import { z } from "zod";
import { appleClientConfig, revokeAppleTokens } from "../../server-lib/apple";
import { generateUsernameId } from "../../server-lib/content";
import { passesCsrf } from "../../server-lib/csrf";
import { queueDmPurge } from "../../server-lib/dm/threads";
import {
  ACCOUNT_DELETE_FAILED_ERROR,
  DELETE_CONFIRMATION_ERROR,
  formatErrorChain,
  GENERIC_ERROR,
} from "../../server-lib/errors";
import {
  removeOther,
  removeQuoterKeepingReposters,
} from "../../server-lib/hot-counters";
import {
  loginWithPassword,
  signupWithPassword,
} from "../../server-lib/password-auth";
import { AURA_POINTS, isAuraEligibleActor } from "../../server-lib/points";
import { captureRequestException } from "../../server-lib/posthog";
import { pushEndpointSchema } from "../../server-lib/push";
import { clearPushPrefsWithoutDevices } from "../../server-lib/push-devices";
import { createR2 } from "../../server-lib/r2";
import { checkRateLimit, RATE_LIMIT_ERROR } from "../../server-lib/ratelimit";
import {
  clearSessionCache,
  invalidateSession,
  invalidateUserSessions,
  resolveSession,
} from "../../server-lib/session";
import {
  deleteSessionCookie,
  setSessionCookie,
} from "../../server-lib/session-cookie";
import type { AppContext } from "./_shared";
import { ctxDb, defer } from "./_shared";

// Auth flows stay OUTSIDE the action() wrapper (FormData/redirect-shaped in
// apps/www). Ported to normal JSON POSTs that return { redirect } | { error };
// the client turns { redirect } into a navigation. Enumeration defense, the
// IP-denylist + auth-rate-limit BEFORE any Argon2 work, and the
// reveal-suspension-only-after-correct-password ordering are all preserved.
// revalidateTag is dropped (cache tags are gone).

// CSRF: the outer server.ts middleware already guards every non-GET, but these
// handlers don't run through action(), so re-check here too (no session/bearer
// yet on login/signup — a plain Origin===Host check).
function csrfBlocked(c: AppContext): boolean {
  return !passesCsrf(c);
}

// The checks and the session mint are shared with the native app's routes
// (server-lib/password-auth.ts); the website gets the session as a cookie.
export async function loginHandler(c: AppContext): Promise<Response> {
  if (csrfBlocked(c)) return c.json({ error: GENERIC_ERROR }, 403);

  const result = await loginWithPassword(c, ctxDb(c), "web");
  if (!result.ok) return c.json({ error: result.error });

  setSessionCookie(c, result.token, new Date(result.expiresAt));
  return c.json({ redirect: "/inbox" });
}

export async function signupHandler(c: AppContext): Promise<Response> {
  if (csrfBlocked(c)) return c.json({ error: GENERIC_ERROR }, 403);

  const result = await signupWithPassword(c, ctxDb(c), "web");
  if (!result.ok) return c.json({ error: result.error });

  setSessionCookie(c, result.token, new Date(result.expiresAt));
  return c.json({ redirect: "/inbox" });
}

const logoutSchema = z.object({
  // The website's Web Push subscription.
  pushEndpoint: pushEndpointSchema.optional(),
  // The native app's Expo push token.
  pushToken: z.string().min(1).max(255).optional(),
});

export async function logoutHandler(c: AppContext): Promise<Response> {
  if (csrfBlocked(c)) return c.json({ error: GENERIC_ERROR }, 403);

  const db = ctxDb(c);
  const { session } = await resolveSession(c, db);

  // An unreadable or invalid body only skips the push cleanup: nothing may
  // stop a sign-out.
  const body = logoutSchema.safeParse(await c.req.json().catch(() => ({})));
  const pushEndpoint = body.success ? body.data.pushEndpoint : undefined;
  const pushToken = body.success ? body.data.pushToken : undefined;

  // A session that was revoked elsewhere (password change, ban, expiry) still
  // has its httpOnly cookie in this browser, and only this response can clear
  // it. Answering 401 left that device unable to sign out.
  if (session && (pushEndpoint || pushToken)) {
    // This device's push row goes in the same batch as the session, so a
    // logout that fails leaves both in place. push_device is named only when
    // the app sent a token, so a website logout never depends on that table.
    // The push deletes must run before the prefs clear, which counts what's
    // left.
    await db.batch([
      db.delete(sessionTable).where(eq(sessionTable.id, session.id)),
      ...(pushEndpoint
        ? [
            db
              .delete(pushSubscriptionTable)
              .where(
                and(
                  eq(pushSubscriptionTable.endpoint, pushEndpoint),
                  eq(pushSubscriptionTable.userId, session.userId),
                ),
              ),
          ]
        : []),
      ...(pushToken
        ? [
            db
              .delete(pushDeviceTable)
              .where(
                and(
                  eq(pushDeviceTable.token, pushToken),
                  eq(pushDeviceTable.userId, session.userId),
                ),
              ),
          ]
        : []),
      clearPushPrefsWithoutDevices(db, eq(userTable.id, session.userId)),
    ]);
    clearSessionCache();
  } else if (session) {
    await invalidateSession(db, session.id, session.userId);
  }
  deleteSessionCookie(c);
  return c.json({ redirect: "/login" });
}

export async function deleteAccountHandler(c: AppContext): Promise<Response> {
  if (csrfBlocked(c)) return c.json({ error: GENERIC_ERROR }, 403);

  const db = ctxDb(c);
  const { user } = await resolveSession(c, db);

  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let confirmation: unknown;
  try {
    confirmation = ((await c.req.json()) as { confirmation?: unknown })
      .confirmation;
  } catch {
    confirmation = undefined;
  }

  // Enforce the confirmation phrase server-side so a programmatic/CSRF call
  // can't trigger this irreversible delete without the explicit phrase.
  if (
    typeof confirmation !== "string" ||
    confirmation.trim().toLowerCase() !== "delete my account"
  ) {
    return c.json({ error: DELETE_CONFIRMATION_ERROR }, 400);
  }

  if (!(await checkRateLimit(c.env, "auth", `delete-account:${user.id}`))) {
    return c.json({ error: RATE_LIMIT_ERROR }, 429);
  }

  const uid = user.id;

  // Apple asks apps to revoke a deleted account's Sign in with Apple tokens.
  // Read them now, while the rows exist; they're revoked after the delete
  // commits. Best effort: nothing here may block the deletion itself.
  let appleRefreshTokens: string[] = [];
  try {
    const rows = await db
      .select({ refreshToken: accountTable.refreshToken })
      .from(accountTable)
      .where(
        and(
          eq(accountTable.userId, uid),
          eq(accountTable.providerId, "apple"),
          isNotNull(accountTable.refreshToken),
        ),
      );
    appleRefreshTokens = await Promise.all(
      rows.flatMap((row) =>
        row.refreshToken ? [aesDecrypt(row.refreshToken)] : [],
      ),
    );
  } catch (err) {
    console.error(
      "Account deletion Apple token read failed:",
      formatErrorChain(err),
    );
    captureRequestException(c, err, {
      distinctId: uid,
      properties: { action: "deleteAccount", phase: "apple-read" },
    });
  }

  let postImageRows: { images: PostImage[] | null }[] = [];
  try {
    postImageRows = await db
      .select({ images: postTable.images })
      .from(postTable)
      .where(and(eq(postTable.authorId, uid), isNotNull(postTable.images)));

    await db.transaction(async (tx) => {
      await tx
        .update(userTable)
        .set({
          followerCount: sql`CASE WHEN ${userTable.followerCount} > 0 THEN ${userTable.followerCount} - 1 ELSE 0 END`,
        })
        .where(
          inArray(
            userTable.id,
            tx
              .select({ id: userFollowTable.followingId })
              .from(userFollowTable)
              .where(eq(userFollowTable.followerId, uid)),
          ),
        );

      if (isAuraEligibleActor(user.createdAt)) {
        await tx
          .update(userTable)
          .set({
            points: sql`CASE WHEN ${userTable.points} >= ${AURA_POINTS.follow} THEN ${userTable.points} - ${AURA_POINTS.follow} ELSE 0 END`,
          })
          .where(
            inArray(
              userTable.id,
              tx
                .select({ id: userFollowTable.followingId })
                .from(userFollowTable)
                .where(eq(userFollowTable.followerId, uid)),
            ),
          );
      }

      await tx
        .update(userTable)
        .set({
          followingCount: sql`CASE WHEN ${userTable.followingCount} > 0 THEN ${userTable.followingCount} - 1 ELSE 0 END`,
        })
        .where(
          inArray(
            userTable.id,
            tx
              .select({ id: userFollowTable.followerId })
              .from(userFollowTable)
              .where(eq(userFollowTable.followingId, uid)),
          ),
        );

      await tx
        .update(postTable)
        .set({
          likeCount: sql`CASE WHEN ${postTable.likeCount} > 0 THEN ${postTable.likeCount} - 1 ELSE 0 END`,
          likerCount: removeOther(postTable.likerCount, uid),
        })
        .where(
          inArray(
            postTable.id,
            tx
              .select({ id: postLikeTable.postId })
              .from(postLikeTable)
              .where(eq(postLikeTable.userId, uid)),
          ),
        );

      await tx
        .update(postTable)
        .set({
          repostCount: sql`CASE WHEN ${postTable.repostCount} > 0 THEN ${postTable.repostCount} - 1 ELSE 0 END`,
          resharerCount: removeOther(postTable.resharerCount, uid),
        })
        .where(
          inArray(
            postTable.id,
            tx
              .select({ id: postRepostTable.postId })
              .from(postRepostTable)
              .where(eq(postRepostTable.userId, uid)),
          ),
        );

      await tx
        .update(postTable)
        .set({
          commentCount: sql`MAX(0, ${postTable.commentCount} - (SELECT COUNT(*) FROM ${postCommentTable} WHERE ${postCommentTable.postId} = ${postTable.id} AND ${postCommentTable.authorId} = ${uid}))`,
          commenterCount: removeOther(postTable.commenterCount, uid),
        })
        .where(
          inArray(
            postTable.id,
            tx
              .select({ id: postCommentTable.postId })
              .from(postCommentTable)
              .where(eq(postCommentTable.authorId, uid)),
          ),
        );

      await tx
        .update(postCommentTable)
        .set({
          likeCount: sql`CASE WHEN ${postCommentTable.likeCount} > 0 THEN ${postCommentTable.likeCount} - 1 ELSE 0 END`,
        })
        .where(
          inArray(
            postCommentTable.id,
            tx
              .select({ id: postCommentLikeTable.commentId })
              .from(postCommentLikeTable)
              .where(eq(postCommentLikeTable.userId, uid)),
          ),
        );

      await tx
        .update(userTable)
        .set({ equippedGroupId: null })
        .where(
          inArray(
            userTable.equippedGroupId,
            tx
              .select({ id: groupTable.id })
              .from(groupTable)
              .where(eq(groupTable.creatorId, uid)),
          ),
        );

      // group_member cascades on user delete; member_count is denormalized and
      // clamped at 0 on leave/kick, so an un-decremented count inflates forever
      // and eventually blocks joins at the cap.
      await tx
        .update(groupTable)
        .set({
          memberCount: sql`CASE WHEN ${groupTable.memberCount} > 0 THEN ${groupTable.memberCount} - 1 ELSE 0 END`,
        })
        .where(
          inArray(
            groupTable.id,
            tx
              .select({ id: groupMemberTable.groupId })
              .from(groupMemberTable)
              .where(eq(groupMemberTable.userId, uid)),
          ),
        );

      // poll_vote cascades too; both denormalized vote counters must follow.
      await tx
        .update(pollOptionTable)
        .set({
          voteCount: sql`CASE WHEN ${pollOptionTable.voteCount} > 0 THEN ${pollOptionTable.voteCount} - 1 ELSE 0 END`,
        })
        .where(
          inArray(
            pollOptionTable.id,
            tx
              .select({ id: pollVoteTable.optionId })
              .from(pollVoteTable)
              .where(eq(pollVoteTable.userId, uid)),
          ),
        );

      await tx
        .update(postTable)
        .set({
          pollVoteCount: sql`CASE WHEN ${postTable.pollVoteCount} > 0 THEN ${postTable.pollVoteCount} - 1 ELSE 0 END`,
          voterCount: removeOther(postTable.voterCount, uid),
        })
        .where(
          inArray(
            postTable.id,
            tx
              .select({ id: pollVoteTable.postId })
              .from(pollVoteTable)
              .where(eq(pollVoteTable.userId, uid)),
          ),
        );

      // The user's quote posts cascade away; the +1 each applied to its quoted
      // post's repost_count is reversed here, mirroring deletePostHandler for a
      // single quote. Counted per quote (like commentCount above) so quoting the
      // same post twice reverses twice.
      const quotes = alias(postTable, "quote");
      await tx
        .update(postTable)
        .set({
          repostCount: sql`MAX(0, ${postTable.repostCount} - (SELECT COUNT(*) FROM ${postTable} AS ${quotes} WHERE ${quotes.quotedPostId} = ${postTable.id} AND ${quotes.authorId} = ${uid}))`,
          // The repost pass above already took off anyone who also reposted.
          resharerCount: removeQuoterKeepingReposters(uid),
        })
        .where(
          inArray(
            postTable.id,
            tx
              .select({ id: postTable.quotedPostId })
              .from(postTable)
              .where(
                and(
                  eq(postTable.authorId, uid),
                  isNotNull(postTable.quotedPostId),
                ),
              ),
          ),
        );

      await tx.delete(messageTable).where(eq(messageTable.receiverId, uid));
      // sender_id has no FK, so a leftover id would make every later reply
      // notify a user row that no longer exists.
      await tx
        .update(messageTable)
        .set({ senderId: null, updatedAt: sql`${messageTable.updatedAt}` })
        .where(eq(messageTable.senderId, uid));
      await tx.delete(accountTable).where(eq(accountTable.userId, uid));
      await tx.delete(noteTable).where(eq(noteTable.userId, uid));
      // Before the cascade drops the dm_thread rows that name the rooms.
      await queueDmPurge(tx, uid);
      await tx.delete(userTable).where(eq(userTable.id, uid));
    });
  } catch (err) {
    // Nothing was removed — reporting the post-delete redirect here would sign
    // the user out believing an irreversible erasure had happened.
    console.error("Account deletion failed:", formatErrorChain(err));
    captureRequestException(c, err, {
      distinctId: uid,
      properties: { action: "deleteAccount", phase: "transaction" },
    });
    return c.json({ error: ACCOUNT_DELETE_FAILED_ERROR }, 500);
  }

  // The row is gone (sessions cascaded with it). Clear this device's cookie and
  // the in-isolate session cache; nothing below may turn success back into an
  // error.
  deleteSessionCookie(c);
  try {
    await invalidateUserSessions(db, uid);
  } catch (err) {
    console.error(
      "Account deletion session cleanup failed:",
      formatErrorChain(err),
    );
    captureRequestException(c, err, {
      distinctId: uid,
      properties: { action: "deleteAccount", phase: "sessions" },
    });
  }

  if (appleRefreshTokens.length > 0) {
    const reportRevoke = (err: unknown) => {
      console.error(
        "Account deletion Apple revoke failed:",
        formatErrorChain(err),
      );
      captureRequestException(c, err, {
        distinctId: uid,
        properties: { action: "deleteAccount", phase: "apple-revoke" },
      });
    };
    const apple = appleClientConfig(c.env);
    if (apple) {
      defer(c)(
        revokeAppleTokens(apple, appleRefreshTokens).catch(reportRevoke),
      );
    } else {
      reportRevoke(new Error("Apple sign-in is not configured"));
    }
  }

  const r2 = createR2(c.env);
  if (r2) {
    try {
      await r2.deletePostImages(
        postImageRows.flatMap((row) => row.images ?? []),
      );
      await r2.deleteR2Avatar(user.imageUrl);
      await r2.deleteR2Banner(user.bannerImageUrl);
    } catch (err) {
      // Orphaned objects are reclaimed by the bucket lifecycle rule; a falsely
      // reported deletion would not be.
      console.error(
        "Account deletion R2 cleanup failed:",
        formatErrorChain(err),
      );
      captureRequestException(c, err, {
        distinctId: uid,
        properties: { action: "deleteAccount", phase: "r2" },
      });
    }
  }

  return c.json({ redirect: "/login" });
}

// Re-exported so the OAuth callback can mint accounts with the same id shape.
export { generateUsernameId, nanoid };
