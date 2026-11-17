// Secrets are provisioned via `wrangler secret put` (Phase 2 deploy) and appear
// on the request `env` at runtime, but the generated worker-configuration.d.ts
// only types `vars`/bindings — so this augments the binding type with the
// secrets server-lib reads. Marked Partial: local/test runs may not set them,
// and every consumer already fails open / no-ops when a secret is absent.
export type Secrets = {
  TURSO_CONNECTION_URL: string;
  TURSO_AUTH_TOKEN: string;
  AES_256_GCM_KEY: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_REDIRECT_URI: string;
  // Comma-separated OAuth client ids whose ID tokens the native app's Google
  // sign-in may present (iOS, Android and web client ids). See
  // api/auth/native.ts.
  GOOGLE_NATIVE_CLIENT_IDS: string;
  // Sign in with Apple for the native app (api/auth/native.ts and account
  // deletion). APPLE_PRIVATE_KEY is the .p8 file's PEM text; APPLE_BUNDLE_ID
  // is both the ID token audience and the client id for Apple's token calls.
  APPLE_TEAM_ID: string;
  APPLE_KEY_ID: string;
  APPLE_PRIVATE_KEY: string;
  APPLE_BUNDLE_ID: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  // Expo access token for native app pushes (expo-push.ts). Optional: Expo
  // accepts unauthenticated sends until enhanced push security is turned on
  // for the project, and then rejects any send without it.
  EXPO_ACCESS_TOKEN: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET: string;
  R2_PUBLIC_URL: string;
  // Comma-separated moderator usernames (server-only; see moderation.ts).
  MODERATOR_USERS: string;
  // Umamin Pro checkout + order webhook (see server-lib/lemonsqueezy.ts).
  // Per-environment: staging points at a test-mode store, production at the
  // live one, so a replayed test order can never grant production Pro.
  LEMONSQUEEZY_API_KEY: string;
  LEMONSQUEEZY_STORE_ID: string;
  LEMONSQUEEZY_VARIANT_ID: string;
  LEMONSQUEEZY_WEBHOOK_SECRET: string;
  // TypeSafe API key for the content classifier (content-classifier.ts).
  // Unset means nothing is classified, so local dev and tests make no calls.
  TYPESAFE_AI_API_KEY: string;
};

// FLAGS_FORCE_ON is typed by wrangler as staging's exact literal, but it is a
// comma-separated list that .dev.vars and tests override freely.
export type AppEnv = Omit<Env, "FLAGS_FORCE_ON"> & {
  FLAGS_FORCE_ON?: string;
} & Partial<Secrets>;
