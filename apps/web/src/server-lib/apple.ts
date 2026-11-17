import { type AppleClientConfig, revokeToken } from "@umamin/auth/apple";
import type { AppEnv } from "./env";

// Sign in with Apple config for the native app's route and account deletion.

export const APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys";
export const APPLE_ISSUER = "https://appleid.apple.com";

/** Null unless all four Apple secrets are set. */
export function appleClientConfig(env: AppEnv): AppleClientConfig | null {
  const teamId = env.APPLE_TEAM_ID?.trim();
  const keyId = env.APPLE_KEY_ID?.trim();
  const privateKey = env.APPLE_PRIVATE_KEY?.trim();
  const clientId = env.APPLE_BUNDLE_ID?.trim();
  if (!teamId || !keyId || !privateKey || !clientId) return null;
  return { teamId, keyId, privateKey, clientId };
}

/**
 * Revokes each decrypted refresh token. Every token is tried; the first
 * failure is rethrown after the rest have run, so the caller can report it.
 */
export async function revokeAppleTokens(
  config: AppleClientConfig,
  refreshTokens: string[],
): Promise<void> {
  const results = await Promise.allSettled(
    refreshTokens.map((token) => revokeToken(config, token)),
  );
  const failed = results.find(
    (r): r is PromiseRejectedResult => r.status === "rejected",
  );
  if (failed) throw failed.reason;
}
