// Pure helpers for the native auth routes (/api/auth/native/*): reading the
// session out of a response and turning their errors into what the screens
// show. Kept free of React and native modules so it can be unit tested.

export type NativeAuthIntent = "login" | "register" | "link";
export type SocialProvider = "google" | "apple";
export type NativeSession = { token: string; expiresAt: number };

/** `{ token, expiresAt }` from a native auth or password response, or null. */
export function readNativeSession(res: unknown): NativeSession | null {
  if (!res || typeof res !== "object") return null;
  const { token, expiresAt } = res as { token?: unknown; expiresAt?: unknown };
  if (typeof token !== "string" || token.length === 0) return null;
  // The server may send epoch milliseconds or an ISO date. A missing expiry
  // is still a usable token: the first 401 decides when it's dead.
  let ms = 0;
  if (typeof expiresAt === "number" && Number.isFinite(expiresAt)) {
    ms = expiresAt;
  } else if (typeof expiresAt === "string") {
    const parsed = Date.parse(expiresAt);
    ms = Number.isNaN(parsed) ? 0 : parsed;
  }
  return { token, expiresAt: ms };
}

// The codes the website's Google callback puts in ?error= (apps/web
// lib/google-auth-errors.ts), plus the ones only a native route can hit.
const AUTH_ERROR_CODES = [
  "cancelled",
  "expired",
  "failed",
  "rate_limited",
  "blocked",
  "no_account",
  "already_linked",
  "has_google",
  "has_apple",
  "banned",
] as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

function isAuthErrorCode(value: unknown): value is AuthErrorCode {
  return (
    typeof value === "string" &&
    (AUTH_ERROR_CODES as readonly string[]).includes(value)
  );
}

const PROVIDER_LABEL: Record<SocialProvider, string> = {
  google: "Google",
  apple: "Apple",
};

function codeMessage(code: AuthErrorCode, provider: SocialProvider): string {
  const name = PROVIDER_LABEL[provider];
  switch (code) {
    case "cancelled":
      return "Nothing changed. You can try again when you're ready.";
    case "expired":
      return "That sign-in took too long or was already used. Try again.";
    case "failed":
      return `Something went wrong while signing you in with ${name}. Try again.`;
    case "rate_limited":
      return "Too many requests. Try again in a minute.";
    case "blocked":
      return "Your access has been blocked.";
    case "no_account":
      return `That ${name} account isn't linked to an Umamin account.`;
    case "already_linked":
      return `That ${name} account is already connected to a different profile.`;
    case "has_google":
      return "This profile already has a Google account. Disconnect it before connecting another.";
    case "has_apple":
      return "This profile already has an Apple account connected.";
    case "banned":
      return SUSPENDED_FALLBACK;
  }
}

// The website's /banned page copy, for a provider sign-in that only says the
// account is suspended without the reason.
export const SUSPENDED_FALLBACK =
  "This account has been suspended for violating Umamin's community guidelines. If you believe this was a mistake, log in with your password to see the reason, or reach out to support.";

// accountSuspendedMessage() in apps/web server-lib/errors.ts starts every
// suspension message with this sentence, with or without a reason after it.
const SUSPENDED_PREFIX = "Your account has been suspended.";

export function isSuspendedMessage(message: string | null | undefined) {
  return !!message && message.trim().startsWith(SUSPENDED_PREFIX);
}

const NO_ACCOUNT_TEXT =
  /\bno account found\b|isn't linked to an Umamin account/i;

export type AuthFailure = {
  message: string;
  code: AuthErrorCode | null;
  suspended: boolean;
};

/**
 * What to show for a failed native auth call. Accepts `{ error, code }`, or a
 * bare code in `error`, or a plain message.
 */
export function describeAuthFailure(
  res: { error: string; code?: unknown },
  provider: SocialProvider = "google",
): AuthFailure {
  // The native routes call a suspension `suspended`; the website's
  // callback, which this list follows, calls it `banned`.
  const sent = res.code === "suspended" ? "banned" : res.code;
  const code = isAuthErrorCode(sent)
    ? sent
    : isAuthErrorCode(res.error)
      ? res.error
      : // An older server may send only the website's sentence.
        NO_ACCOUNT_TEXT.test(res.error)
        ? "no_account"
        : null;

  if (isSuspendedMessage(res.error)) {
    return { message: res.error.trim(), code: "banned", suspended: true };
  }
  if (code === "banned") {
    // A code with a real message beside it keeps the server's wording.
    const message =
      res.error && res.error !== code ? res.error : SUSPENDED_FALLBACK;
    return { message, code, suspended: true };
  }
  if (code) {
    // Prefer the server's sentence when it sent one beside the code.
    const message =
      res.error && res.error !== code && !isAuthErrorCode(res.error)
        ? res.error
        : codeMessage(code, provider);
    return { message, code, suspended: false };
  }
  return { message: res.error, code: null, suspended: false };
}

/** First message per field from a zod error, keyed by the top-level path. */
export function fieldErrors<K extends string>(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key !== "string") continue;
    if (!(key in out)) out[key as K] = issue.message;
  }
  return out;
}
