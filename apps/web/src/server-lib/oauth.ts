import type { GoogleOAuthConfig } from "@umamin/auth/google";
import type { AppEnv } from "./env";

// apps/www built a singleton Google client at module init from process.env. On
// Workers the config is read per request from the request env instead (the
// Workers "explicit deps" rule).
//
// Production answers on two domains while the site moves from umamin.link to
// umamin.app. Google sends the user back to the redirect URI the login
// started with, and the state cookie lives on that host, so each host needs
// its own callback. A request on one of these hosts gets the configured
// callback path on its own origin. Every other host (staging, local) uses
// GOOGLE_REDIRECT_URI as configured. Each URI is registered on the OAuth
// client in Google Cloud.
const PRODUCTION_HOSTS = new Set(["www.umamin.link", "www.umamin.app"]);

export function googleOAuthConfig(
  env: AppEnv,
  requestUrl?: string,
): GoogleOAuthConfig {
  return {
    clientId: env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
    redirectUri: redirectUriFor(env.GOOGLE_REDIRECT_URI ?? "", requestUrl),
  };
}

function redirectUriFor(configured: string, requestUrl: string | undefined) {
  if (!requestUrl) return configured;
  let configuredUrl: URL;
  let request: URL;
  try {
    configuredUrl = new URL(configured);
    request = new URL(requestUrl);
  } catch {
    return configured;
  }
  if (
    request.protocol !== "https:" ||
    !PRODUCTION_HOSTS.has(configuredUrl.host) ||
    !PRODUCTION_HOSTS.has(request.host)
  ) {
    return configured;
  }
  return `${request.origin}${configuredUrl.pathname}`;
}
