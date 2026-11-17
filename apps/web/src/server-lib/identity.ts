import { accountTable, userTable } from "@umamin/db/schema/user";
import { and, eq, type SQL, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import * as z from "zod";
import { generateUsernameId } from "./content";
import type { Db } from "./db";
import { createSession, generateSessionToken } from "./session";

// Sign-in with a provider identity (Google or Apple), shared by the website's
// Google callback and the native app's routes. It decides what the identity
// may do (sign in, create an account, attach to the signed-in account) and
// mints the session, but leaves cookies, redirects and response shapes to the
// caller.
//
// Every query on oauth_account names its columns. The table gained a nullable
// refresh_token column, and code can deploy before that migration lands (see
// packages/db/AGENTS.md); a whole-row select or a Drizzle insert names every
// schema column and would fail Google sign-in in that window. refresh_token is
// only written when the identity carries one (Apple), and never read here.

export type IdentityProviderId = "google" | "apple";
export type IdentityIntent = "login" | "register" | "link";

export type Identity = {
  providerId: IdentityProviderId;
  // The provider's stable user id (the ID token's `sub`).
  sub: string;
  email: string;
  // Shown on the linked-account card only, never as a profile picture. Empty
  // when the provider has none.
  picture: string;
  // Already encrypted. Stored on the account row whenever present.
  refreshToken?: string;
};

export type IdentityErrorCode =
  // A link was asked for without a signed-in viewer.
  | "session_expired"
  // A sign-in found no account and the intent wasn't "register".
  | "no_account"
  // The identity is linked to a different profile.
  | "already_linked"
  // The viewer's profile already has an identity from this provider.
  | "has_provider"
  // The linked account is banned.
  | "suspended";

export type IdentityOutcome =
  | {
      status: "signed_in";
      // True when this call created the account.
      created: boolean;
      userId: string;
      token: string;
      expiresAt: number;
    }
  // The identity is now (or already was) on the viewer's profile.
  | { status: "linked"; userId: string }
  // A login or register intent from a viewer who is already signed in. Sign-in
  // never changes which identities a profile has.
  | { status: "already_signed_in"; userId: string }
  | { status: "error"; code: "suspended"; banReason: string | null }
  | { status: "error"; code: Exclude<IdentityErrorCode, "suspended"> };

// Google's ID token claims. The picture is pinned to Google's own CDN: the
// linked-account card renders it as a raw <img src>.
export const googleClaimsSchema = z.object({
  sub: z.string(),
  picture: z
    .url()
    .optional()
    .transform((value) => {
      if (!value) return undefined;
      try {
        const url = new URL(value);
        return url.protocol === "https:" &&
          url.hostname === "lh3.googleusercontent.com"
          ? value
          : undefined;
      } catch {
        return undefined;
      }
    }),
  email: z.email(),
});

// The column list and values for a new oauth_account row, naming
// refresh_token only when there is one to store.
function accountInsert(identity: Identity, userId: string) {
  const columns: SQL[] = [
    sql`provider_user_id`,
    sql`email`,
    sql`picture`,
    sql`user_id`,
    sql`provider_id`,
  ];
  const values: SQL[] = [
    sql`${identity.sub}`,
    sql`${identity.email}`,
    sql`${identity.picture}`,
    sql`${userId}`,
    sql`${identity.providerId}`,
  ];
  if (identity.refreshToken !== undefined) {
    columns.push(sql`refresh_token`);
    values.push(sql`${identity.refreshToken}`);
  }
  return {
    columns: sql.join(columns, sql`, `),
    values: sql.join(values, sql`, `),
  };
}

async function storeRefreshToken(db: Db, identity: Identity): Promise<void> {
  if (identity.refreshToken === undefined) return;
  await db
    .update(accountTable)
    .set({ refreshToken: identity.refreshToken })
    .where(
      and(
        eq(accountTable.providerId, identity.providerId),
        eq(accountTable.providerUserId, identity.sub),
      ),
    );
}

async function mintSession(db: Db, userId: string) {
  const token = generateSessionToken();
  const session = await createSession(db, token, userId);
  return { token, expiresAt: session.expiresAt };
}

/**
 * Signs in, registers or links with a verified provider identity. The caller
 * must have verified the identity (the ID token's signature, or a token taken
 * straight from the provider over TLS) and checked the IP denylist and rate
 * limit. `viewer` is the signed-in account, or null.
 */
export async function signInWithIdentity(
  db: Db,
  identity: Identity,
  intent: IdentityIntent,
  viewer: { id: string } | null,
): Promise<IdentityOutcome> {
  const [existing] = await db
    .select({ userId: accountTable.userId })
    .from(accountTable)
    .where(
      and(
        eq(accountTable.providerId, identity.providerId),
        eq(accountTable.providerUserId, identity.sub),
      ),
    )
    .limit(1);

  if (intent === "link") {
    if (!viewer) return { status: "error", code: "session_expired" };

    if (existing) {
      if (existing.userId !== viewer.id) {
        return { status: "error", code: "already_linked" };
      }
      await storeRefreshToken(db, identity);
      return { status: "linked", userId: viewer.id };
    }

    // Linking never touches imageUrl: the default profile picture is the
    // account's own blobatar, and adopting a provider photo would silently
    // change how someone looks to everyone else.
    //
    // One statement, so two requests racing for the same profile can't both
    // link.
    const { columns, values } = accountInsert(identity, viewer.id);
    const linked = await db.run(sql`
      INSERT INTO oauth_account (${columns})
      SELECT ${values}
      WHERE NOT EXISTS (
        SELECT 1 FROM oauth_account
        WHERE user_id = ${viewer.id} AND provider_id = ${identity.providerId}
      )
    `);
    if (linked.rowsAffected === 0) {
      return { status: "error", code: "has_provider" };
    }
    return { status: "linked", userId: viewer.id };
  }

  if (viewer) return { status: "already_signed_in", userId: viewer.id };

  if (existing) {
    // The provider proved this identity, so a banned account can be told why.
    const [target] = await db
      .select({ bannedAt: userTable.bannedAt, banReason: userTable.banReason })
      .from(userTable)
      .where(eq(userTable.id, existing.userId))
      .limit(1);

    if (target?.bannedAt) {
      return {
        status: "error",
        code: "suspended",
        banReason: target.banReason ?? null,
      };
    }

    await storeRefreshToken(db, identity);
    return {
      status: "signed_in",
      created: false,
      userId: existing.userId,
      ...(await mintSession(db, existing.userId)),
    };
  }

  // No linked account and nobody signed in: only "register" may create one.
  if (intent !== "register") return { status: "error", code: "no_account" };

  const userId = nanoid();
  const { columns, values } = accountInsert(identity, userId);
  await db.transaction(async (tx) => {
    await tx.insert(userTable).values({
      id: userId,
      username: `user_${generateUsernameId()}`,
    });
    await tx.run(
      sql`INSERT INTO oauth_account (${columns}) VALUES (${values})`,
    );
  });

  return {
    status: "signed_in",
    created: true,
    userId,
    ...(await mintSession(db, userId)),
  };
}
