import * as z from "zod";
import type { CurrentUserData } from "./types";

// The native app's sign-in routes, POST /api/auth/native/<route>. They return
// a session token for the `Authorization: Bearer` header instead of setting a
// cookie. apps/web/src/api/auth/native.ts implements them.

export const NATIVE_AUTH_ROUTES = {
  login: "/api/auth/native/login",
  signup: "/api/auth/native/signup",
  google: "/api/auth/native/google",
  apple: "/api/auth/native/apple",
} as const;

// "link" attaches the provider identity to the account the request's bearer
// token belongs to. "register" is the only intent that may create an account.
export const nativeAuthIntentSchema = z.enum(["login", "register", "link"]);
export type NativeAuthIntent = z.infer<typeof nativeAuthIntentSchema>;

// The same fields as the website's forms. Username and password rules are
// checked on the server exactly as for the website (registerSchema).
export type NativeLoginInput = { username: string; password: string };
export type NativeSignupInput = {
  username: string;
  password: string;
  confirmPassword: string;
};

export const nativeGoogleSchema = z.object({
  // The ID token from the app's Google sign-in.
  idToken: z.string().min(1).max(8192),
  intent: nativeAuthIntentSchema,
});
export type NativeGoogleInput = z.infer<typeof nativeGoogleSchema>;

export const nativeAppleSchema = z.object({
  identityToken: z.string().min(1).max(8192),
  authorizationCode: z.string().min(1).max(2048),
  // The raw nonce. The app passes the lowercase hex SHA-256 of this value to
  // expo-apple-authentication's signInAsync, Apple puts that hash in the ID
  // token, and the server hashes the raw value again to compare.
  nonce: z.string().min(16).max(256),
  intent: nativeAuthIntentSchema,
});
export type NativeAppleInput = z.infer<typeof nativeAppleSchema>;

export type NativeAuthSuccess = {
  token: string;
  // Milliseconds since the epoch. The server slides it forward on use, so it
  // is a lower bound.
  expiresAt: number;
  // The same object GET /api/me returns as `user`.
  user: CurrentUserData;
};

export const NATIVE_AUTH_ERROR_CODES = [
  "invalid_input",
  "invalid_credentials",
  "username_taken",
  "invalid_token",
  "no_account",
  "already_linked",
  "has_provider",
  "unauthorized",
  "suspended",
  "blocked",
  "rate_limited",
  "not_configured",
  "failed",
] as const;
export type NativeAuthErrorCode = (typeof NATIVE_AUTH_ERROR_CODES)[number];

// `error` is text the app can show as is. `code` is for branching, for
// example offering sign-up on `no_account`.
export type NativeAuthError = { error: string; code: NativeAuthErrorCode };

export type NativeAuthResult = NativeAuthSuccess | NativeAuthError;
