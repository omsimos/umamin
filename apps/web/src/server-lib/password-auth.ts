import type { NativeAuthErrorCode } from "@umamin/contracts/native-auth";
import { userTable } from "@umamin/db/schema/user";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { nanoid } from "nanoid";
import { hash, verify } from "./argon2";
import type { AppBindings } from "./context";
import type { Db } from "./db";
import {
  ACCESS_BLOCKED_ERROR,
  accountSuspendedMessage,
  formatErrorChain,
  isUniqueConstraintViolation,
  USERNAME_TAKEN_ERROR,
} from "./errors";
import { extractClientIp, rateLimitKeyForIp } from "./ip";
import { isIpDenied } from "./ip-denylist";
import { isReservedModeratorName } from "./moderation";
import { captureRequestException } from "./posthog";
import { checkRateLimit, RATE_LIMIT_ERROR } from "./ratelimit";
import { registerSchema } from "./schema";
import { createSession, generateSessionToken, sessionInsert } from "./session";

// Password login and signup, shared by the website's cookie handlers
// (api/actions/auth.ts) and the native app's bearer routes
// (api/auth/native.ts). Both clients get the same validation, IP denylist,
// rate limits, Argon2 timing equalization, suspension rule and reserved-name
// rule, and spend the same rate-limit budgets. The caller decides how to hand
// over the session: a cookie or a token in the body.

export const INCORRECT_CREDENTIALS_ERROR = "Incorrect username or password";
const UNEXPECTED_ERROR = "An unexpected error occurred";

type PasswordAuthCode = Extract<
  NativeAuthErrorCode,
  | "invalid_input"
  | "invalid_credentials"
  | "username_taken"
  | "suspended"
  | "blocked"
  | "rate_limited"
  | "failed"
>;

export type PasswordAuthResult =
  | { ok: true; userId: string; token: string; expiresAt: number }
  | { ok: false; code: PasswordAuthCode; error: string };

// Which client asked, for error reports only.
type Client = "web" | "native";

const failure = (
  code: PasswordAuthCode,
  error: string,
): PasswordAuthResult => ({ ok: false, code, error });

export async function loginWithPassword(
  c: Context<AppBindings>,
  db: Db,
  client: Client,
): Promise<PasswordAuthResult> {
  let body: { username?: unknown; password?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return failure("invalid_credentials", INCORRECT_CREDENTIALS_ERROR);
  }

  const { username, password } = body ?? {};
  const normalizedUsername =
    typeof username === "string" ? username.trim().toLowerCase() : "";

  if (
    typeof username !== "string" ||
    normalizedUsername.length < 5 ||
    normalizedUsername.length > 20 ||
    !/^[a-zA-Z0-9_-]+$/.test(normalizedUsername)
  ) {
    return failure("invalid_credentials", INCORRECT_CREDENTIALS_ERROR);
  }

  if (
    typeof password !== "string" ||
    password.length < 5 ||
    password.length > 255
  ) {
    return failure("invalid_credentials", INCORRECT_CREDENTIALS_ERROR);
  }

  const ip = extractClientIp((n) => c.req.header(n));
  if (await isIpDenied(c.env.KV, ip)) {
    return failure("blocked", ACCESS_BLOCKED_ERROR);
  }
  if (
    !(await checkRateLimit(c.env, "auth", `login:${rateLimitKeyForIp(ip)}`))
  ) {
    return failure("rate_limited", RATE_LIMIT_ERROR);
  }
  // Checked after the IP limit, so a client that is already over its own
  // budget can't spend this username's budget too.
  if (
    !(await checkRateLimit(
      c.env,
      "login-account",
      `login:u:${normalizedUsername}`,
    ))
  ) {
    return failure("rate_limited", RATE_LIMIT_ERROR);
  }

  try {
    const [existingUser] = await db
      .select({
        id: userTable.id,
        passwordHash: userTable.passwordHash,
        bannedAt: userTable.bannedAt,
        banReason: userTable.banReason,
      })
      .from(userTable)
      .where(eq(userTable.username, normalizedUsername))
      .limit(1);

    if (!existingUser?.passwordHash) {
      // Spend comparable Argon2 CPU on the not-found path so response time
      // doesn't reveal which usernames exist (enumeration oracle).
      await hash(password).catch(() => undefined);
      return failure("invalid_credentials", INCORRECT_CREDENTIALS_ERROR);
    }

    const validPassword = await verify(existingUser.passwordHash, password);
    if (!validPassword) {
      return failure("invalid_credentials", INCORRECT_CREDENTIALS_ERROR);
    }

    // Reveal suspension only AFTER a correct password — never before.
    if (existingUser.bannedAt) {
      return failure(
        "suspended",
        accountSuspendedMessage(existingUser.banReason),
      );
    }

    const token = generateSessionToken();
    const session = await createSession(db, token, existingUser.id);
    return {
      ok: true,
      userId: existingUser.id,
      token,
      expiresAt: session.expiresAt,
    };
  } catch (err) {
    console.error("Login error:", formatErrorChain(err));
    captureRequestException(c, err, {
      properties: { action: "login", ...(client === "native" && { client }) },
    });
    return failure("failed", UNEXPECTED_ERROR);
  }
}

export async function signupWithPassword(
  c: Context<AppBindings>,
  db: Db,
  client: Client,
): Promise<PasswordAuthResult> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    raw = undefined;
  }

  const data = (raw ?? {}) as { username?: string };
  const validatedFields = registerSchema.safeParse({
    ...(raw as object),
    username: data.username?.trim().toLowerCase(),
  });

  if (!validatedFields.success) {
    return failure("invalid_input", "Invalid input");
  }

  const ip = extractClientIp((n) => c.req.header(n));
  if (await isIpDenied(c.env.KV, ip)) {
    return failure("blocked", ACCESS_BLOCKED_ERROR);
  }
  if (
    !(await checkRateLimit(c.env, "auth", `signup:${rateLimitKeyForIp(ip)}`))
  ) {
    return failure("rate_limited", RATE_LIMIT_ERROR);
  }

  // After the limiter, so the private moderator roster can't be probed past
  // the per-IP budget.
  if (
    isReservedModeratorName(
      validatedFields.data.username,
      c.env.MODERATOR_USERS,
    )
  ) {
    return failure("username_taken", USERNAME_TAKEN_ERROR);
  }

  const passwordHash = await hash(validatedFields.data.password);

  try {
    // One batch, so a failed session write can't leave an account behind
    // that the owner can neither sign into nor sign up for again.
    const userId = nanoid();
    const token = generateSessionToken();
    const { session, query: insertSession } = await sessionInsert(
      db,
      token,
      userId,
    );
    await db.batch([
      db.insert(userTable).values({
        id: userId,
        username: validatedFields.data.username.toLowerCase(),
        passwordHash,
      }),
      insertSession,
    ]);
    return { ok: true, userId, token, expiresAt: session.expiresAt };
  } catch (err) {
    if (isUniqueConstraintViolation(err, "user.username")) {
      return failure("username_taken", USERNAME_TAKEN_ERROR);
    }
    console.error("Signup error:", formatErrorChain(err));
    captureRequestException(c, err, {
      properties: { action: "signup", ...(client === "native" && { client }) },
    });
    return failure("failed", UNEXPECTED_ERROR);
  }
}
