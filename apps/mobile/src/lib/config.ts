import { parseVerifiedUsers } from "./verified";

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

// Usernames that get the verified check, the same list as the website's
// VITE_VERIFIED_USERS for that environment. Unset means nobody shows one.
export const VERIFIED_USERS = parseVerifiedUsers(
  process.env.EXPO_PUBLIC_VERIFIED_USERS,
);

// Google Sign-In client ids from Google Cloud. The server checks the ID
// token's audience against the web client id; iOS also needs its own client.
// A build without them hides the Google button instead of failing on tap.
export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || null;
export const GOOGLE_IOS_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || null;
