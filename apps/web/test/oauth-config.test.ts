import { describe, expect, it } from "vitest";
import type { AppEnv } from "../src/server-lib/env";
import { googleOAuthConfig } from "../src/server-lib/oauth";

const PRODUCTION = {
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
  GOOGLE_REDIRECT_URI: "https://www.umamin.link/auth/google/callback",
} as AppEnv;

const STAGING = {
  ...PRODUCTION,
  GOOGLE_REDIRECT_URI: "https://dev.umamin.link/auth/google/callback",
} as AppEnv;

describe("googleOAuthConfig", () => {
  // The state cookie lives on the host the login started on, so Google must
  // send the user back to that same host.
  it("sends a login on umamin.app back to umamin.app", () => {
    expect(
      googleOAuthConfig(PRODUCTION, "https://www.umamin.app/auth/google")
        .redirectUri,
    ).toBe("https://www.umamin.app/auth/google/callback");
  });

  it("keeps the configured callback on umamin.link", () => {
    expect(
      googleOAuthConfig(PRODUCTION, "https://www.umamin.link/auth/google")
        .redirectUri,
    ).toBe("https://www.umamin.link/auth/google/callback");
  });

  // Only registered production hosts may pick their own callback.
  it("ignores a host that isn't on the list", () => {
    expect(
      googleOAuthConfig(PRODUCTION, "https://evil.example/auth/google")
        .redirectUri,
    ).toBe("https://www.umamin.link/auth/google/callback");
    expect(
      googleOAuthConfig(PRODUCTION, "https://umamin.app/auth/google")
        .redirectUri,
    ).toBe("https://www.umamin.link/auth/google/callback");
  });

  it("leaves staging and local development on their configured callback", () => {
    expect(
      googleOAuthConfig(STAGING, "https://www.umamin.app/auth/google")
        .redirectUri,
    ).toBe("https://dev.umamin.link/auth/google/callback");
    expect(
      googleOAuthConfig(PRODUCTION, "http://localhost:5173/auth/google")
        .redirectUri,
    ).toBe("https://www.umamin.link/auth/google/callback");
  });
});
