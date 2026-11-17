import { accountTable, sessionTable, userTable } from "@umamin/db/schema/user";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/server-lib/db";
import {
  type Identity,
  type IdentityProviderId,
  signInWithIdentity,
} from "../src/server-lib/identity";
import {
  __clearSessionCache,
  hashSessionToken,
} from "../src/server-lib/session";
import { makeTestDb } from "./helpers/db";

function identity(
  providerId: IdentityProviderId,
  over: Partial<Identity> = {},
): Identity {
  return {
    providerId,
    sub: `${providerId}-sub-1`,
    email: `someone@${providerId}.test`,
    picture: "",
    ...over,
  };
}

async function linkedRows(db: Db) {
  return db
    .select({
      providerId: accountTable.providerId,
      providerUserId: accountTable.providerUserId,
      userId: accountTable.userId,
      refreshToken: accountTable.refreshToken,
    })
    .from(accountTable)
    .orderBy(accountTable.providerId);
}

describe("signInWithIdentity (real libSQL)", () => {
  let db: Db;

  beforeEach(async () => {
    __clearSessionCache();
    db = await makeTestDb();
    await db.insert(userTable).values([
      { id: "me", username: "me_user" },
      { id: "other", username: "other_user" },
    ]);
  });

  describe.each(["google", "apple"] as const)("%s", (providerId) => {
    it("registers a new account with a session", async () => {
      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "register",
        null,
      );

      expect(outcome.status).toBe("signed_in");
      if (outcome.status !== "signed_in") return;
      expect(outcome.created).toBe(true);
      const [session] = await db
        .select({ id: sessionTable.id, userId: sessionTable.userId })
        .from(sessionTable);
      expect(session).toEqual({
        id: await hashSessionToken(outcome.token),
        userId: outcome.userId,
      });
      const [row] = await linkedRows(db);
      expect(row).toMatchObject({ providerId, userId: outcome.userId });
    });

    it("signs in the account the identity is linked to", async () => {
      await signInWithIdentity(db, identity(providerId), "link", { id: "me" });

      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "login",
        null,
      );
      expect(outcome).toMatchObject({
        status: "signed_in",
        created: false,
        userId: "me",
      });
    });

    it("never creates an account from a login", async () => {
      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "login",
        null,
      );
      expect(outcome).toEqual({ status: "error", code: "no_account" });
      expect(await linkedRows(db)).toHaveLength(0);
    });

    it("links to the signed-in profile", async () => {
      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "link",
        {
          id: "me",
        },
      );
      expect(outcome).toEqual({ status: "linked", userId: "me" });
      expect(await linkedRows(db)).toMatchObject([
        { providerId, userId: "me" },
      ]);
    });

    it("refuses a link without a signed-in profile", async () => {
      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "link",
        null,
      );
      expect(outcome).toEqual({ status: "error", code: "session_expired" });
    });

    it("refuses to move an identity linked to another profile", async () => {
      await signInWithIdentity(db, identity(providerId), "link", {
        id: "other",
      });

      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "link",
        {
          id: "me",
        },
      );
      expect(outcome).toEqual({ status: "error", code: "already_linked" });
      expect(await linkedRows(db)).toMatchObject([{ userId: "other" }]);
    });

    it("refuses a second identity from the same provider", async () => {
      await signInWithIdentity(db, identity(providerId), "link", { id: "me" });

      const outcome = await signInWithIdentity(
        db,
        identity(providerId, { sub: `${providerId}-sub-2` }),
        "link",
        { id: "me" },
      );
      expect(outcome).toEqual({ status: "error", code: "has_provider" });
      expect(await linkedRows(db)).toHaveLength(1);
    });

    it("tells a banned account why instead of signing it in", async () => {
      await signInWithIdentity(db, identity(providerId), "link", { id: "me" });
      await db
        .update(userTable)
        .set({ bannedAt: new Date(), banReason: "spam" })
        .where(eq(userTable.id, "me"));

      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "login",
        null,
      );
      expect(outcome).toEqual({
        status: "error",
        code: "suspended",
        banReason: "spam",
      });
      expect(await db.select().from(sessionTable)).toHaveLength(0);
    });

    it("never signs in over an existing session", async () => {
      const outcome = await signInWithIdentity(
        db,
        identity(providerId),
        "register",
        { id: "me" },
      );
      expect(outcome).toEqual({ status: "already_signed_in", userId: "me" });
      expect(await linkedRows(db)).toHaveLength(0);
    });
  });

  // The provider check is per provider, so a Google profile can add Apple.
  it("links Apple to a profile that already has Google", async () => {
    await signInWithIdentity(db, identity("google"), "link", { id: "me" });

    const outcome = await signInWithIdentity(db, identity("apple"), "link", {
      id: "me",
    });
    expect(outcome).toEqual({ status: "linked", userId: "me" });
    expect((await linkedRows(db)).map((r) => r.providerId)).toEqual([
      "apple",
      "google",
    ]);
  });

  it("stores the refresh token on register and replaces it on sign-in", async () => {
    await signInWithIdentity(
      db,
      identity("apple", { refreshToken: "enc-1" }),
      "register",
      null,
    );
    expect((await linkedRows(db))[0]?.refreshToken).toBe("enc-1");

    await signInWithIdentity(
      db,
      identity("apple", { refreshToken: "enc-2" }),
      "login",
      null,
    );
    expect((await linkedRows(db))[0]?.refreshToken).toBe("enc-2");

    // A sign-in without a fresh token keeps the stored one.
    await signInWithIdentity(db, identity("apple"), "login", null);
    expect((await linkedRows(db))[0]?.refreshToken).toBe("enc-2");
  });

  it("stores the refresh token on link", async () => {
    await signInWithIdentity(
      db,
      identity("apple", { refreshToken: "enc-1" }),
      "link",
      { id: "me" },
    );
    expect((await linkedRows(db))[0]?.refreshToken).toBe("enc-1");
  });
});
