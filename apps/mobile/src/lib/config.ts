// The Worker that serves the website also serves the app's API. EAS build
// profiles set this per environment (see eas.json); a local `expo start`
// without it talks to staging.
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? "https://dev.umamin.link"
).replace(/\/+$/, "");

// Links the app hands out (share sheets, "copy link") always point at
// production, even from a staging build, the same way the website's share
// links do.
export const PUBLIC_SITE_URL = "https://www.umamin.link";
