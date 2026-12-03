# apps/mobile

The native Umamin app for iOS and Android, built with Expo SDK 58, Expo Router
and React Native 0.88. It talks to the same Hono API as the website
(`apps/web`), authenticated with `Authorization: Bearer <session token>`. It has
no ads, sells nothing and doesn't include Umamin Chat.

## Check the Expo docs, not your memory

Expo changes its APIs every SDK. Before writing code against an Expo, EAS or
React Native API, read the SDK 58 docs at
`https://docs.expo.dev/versions/v58.0.0/`, or start from
`https://docs.expo.dev/llms.txt`. Add packages with `npx expo install <pkg>`
from this folder so the version matches the SDK. Plain `pnpm add` can pick a
version the SDK doesn't support.

## Commands

```sh
pnpm --filter=mobile dev           # expo start (needs a development build, not Expo Go)
pnpm --filter=mobile check-types
pnpm --filter=mobile test          # Vitest, pure modules in src/lib only
npx expo export --platform android # from this folder: proves Metro can bundle
npx expo-doctor                    # dependency and config check
```

There is no `build` script on purpose, so `pnpm build` and CI skip the app.
Builds run on EAS (`npx eas-cli@latest build --profile development|preview|production`).
`eas.json` sets `EXPO_PUBLIC_API_URL` per profile: staging for development and
preview, production for production. A local `expo start` without it talks to
staging.

It also sets `EXPO_PUBLIC_VERIFIED_USERS`, the comma-separated usernames that
get the verified check. It mirrors the website's `VITE_VERIFIED_USERS`:
development and preview use the list in `apps/web/.env.staging`, production
the list in `apps/web/.env.production`. Update both apps together.
`src/lib/config.ts` reads it, and nobody shows a check when it's unset.
`EXPO_PUBLIC_*` values are inlined when Metro bundles, so changing one needs a
new build or update.

`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is the website's Google OAuth web client:
the staging one for development and preview, the production one for
production. The Google button stays hidden without it. On Android the ID
token names this client as its audience, so the server's
`GOOGLE_NATIVE_CLIENT_IDS` must list it (see `apps/web/ENVIRONMENT.md`). The
same Google Cloud project also needs an Android OAuth client for
`link.umamin.app` with the SHA-1 of each key that signs the app: the upload
key for builds installed straight from EAS, and Play App Signing for installs
from Google Play. Without it Google sign-in fails with `DEVELOPER_ERROR`.

EAS signs every Android build with the Play listing's upload key, the
default "PWABuilder upload key" in the project's EAS credentials. It is the
key the earlier PWABuilder app was uploaded with, and Play rejects a bundle
signed with any other.

Android push goes through Firebase Cloud Messaging. EAS builds get
`google-services.json` from the `GOOGLE_SERVICES_JSON` file variable
(`app.config.ts`), and the FCM V1 service account key goes in the project's
EAS credentials. Without them a build still works, but Android gets no push
token and registers no device.

The native folders (`ios/`, `android/`) are generated and gitignored. Configure
native behavior in `app.config.ts` and config plugins, never by hand.

Google Sign-In, Sign in with Apple and push don't work in Expo Go. Use a
development build.

## Layout

- `src/app/` holds routes only. Paths match the website's so universal links
  open the same screen: `/to/[username]`, `/user/[username]`, `/post/[id]`,
  `/inbox/[messageId]`, `/inbox/chats/[username]`, `/groups/[tag]`.
  - `(auth)` is shown only when signed out and `(app)` only when signed in,
    through `Stack.Protected` in `src/app/_layout.tsx`. `to/[username]` sits
    outside both because sending works signed out.
  - `(app)/(tabs)` has the five native tabs, each with its own stack. Detail
    screens go in `(app)/` beside `(tabs)` and push over the tab bar.
  - Android allows five tabs at most. Adding a tab means removing one.
  - Every URL the system opens the app with goes through
    `src/app/+native-intent.tsx`. It maps Umamin links with
    `systemLinkRoute` in `src/lib/deep-link.ts` and passes every other URL
    through unchanged, because the dev client and sign-in providers use it
    too. A link tapped while signed out waits in `src/lib/pending-link.ts` and
    opens after sign-in. A new screen that a website link should open needs a
    case in `appRouteForUrl`, plus its path in the website's
    `apple-app-site-association` and `LINK_PATH_PREFIXES` in `app.config.ts`.
- `src/components/ui/` is the shared kit: `Text`, `Button`, `IconButton`,
  `TextField`, `Avatar`, `Icon`, the list states and `useToast`. Build screens
  from it so they look like one app.
- `src/lib/api.ts` is the only place that calls `fetch` against the API.
  - `callAction(name, input)` posts to `/api/actions/<name>`. `postJson(path, input)`
    posts to any other JSON route. Both return `Out | { error }` and never throw.
  - `getJson(path)` is for reads and throws `ApiError`, so TanStack Query can
    retry.
- `src/lib/query-keys.ts` lists every query key. Add a key there before using
  it, so a mutation on one screen can invalidate another screen's data.
- `src/providers/auth.tsx` owns the session token: `useAuth()` and `useMe()`.
  The token lives in SecureStore. A 401 signs out only when the server
  rejected the session itself, and only if the request carried the token
  that's still current. A request sent with no token or an older one (during
  a sign-in, a password change or a Fast Refresh of `api.ts`) can't end the
  new session. The native sign-in routes also answer 401 for
  a wrong password or provider token, with a `code` that says so.
- `src/theme/` has the colors converted from `packages/ui` (OKLCH to hex),
  fonts and spacing. Use `useTheme().colors`; never hardcode a color in a
  screen. `ProfileThemeProvider` applies a Pro profile theme to one profile.

## Rules

- Import shared types and rules from `@umamin/contracts/<name>`, never from
  `apps/web`. Contracts must stay free of web and Worker code.
- No purchase, upgrade or Pro upsell anywhere. Pro badges and themes show
  because they come with user data. `src/lib/errors.ts` strips server messages
  that mention Umamin Pro; keep its test passing when a server string changes.
- Every list uses `FlashList` with pull-to-refresh and cursor pagination
  (`nextCursor`, 20 per page).
- Use native presentation over custom UI: `formSheet` routes for sheets,
  `Alert.alert` for confirmations, the native share sheet for sharing.
- Use `haptics` from `src/lib/haptics.ts` in the same places the website buzzes:
  opening a sealed message, liking, voting, reacting.
- A screen or stack with `headerLargeTitle` sets its header color with
  `largeTitleHeaderStyle` from `src/theme/header.ts`, never
  `headerStyle.backgroundColor` directly. iOS 26 hides a large title under a
  colored header.
- Every icon-only control needs an `accessibilityLabel`.
- No sparkle icons. Aura uses `AURA_ICON` from `src/components/aura.tsx`,
  the website's shield-user icon.
- A selected state shows by color alone: no check mark on a segment, no pill
  behind the active tab. `patches/@expo__ui@*.patch` removes the Compose
  segmented button's check mark; recreate it when bumping `@expo/ui`.
  `@expo/ui` also ships a prebuilt Android library that ignores the patch, so
  `expo.autolinking.android.buildFromSource` in `package.json` makes Gradle
  compile it from source. Keep both, or the check mark comes back.
- UI copy follows the repo rules: plain sentences, sentence case, no em dashes.
