# Environment variables — `apps/web`

One rule: **public config is committed, one file per environment. Secrets never
live in a `.env.*` file.**

```
.env.development     local dev            committed   public VITE_*
.env.staging         dev.umamin.link      committed   public VITE_*
.env.production      www.umamin.app       committed   public VITE_*

.dev.vars.example    template for all three files below   committed
.dev.vars            local dev            gitignored  Worker secrets
.secrets.staging     dev.umamin.link      gitignored  Worker secrets → pushed
.secrets.production  www.umamin.app       gitignored  Worker secrets → pushed
```

Plus `wrangler.jsonc` (committed): non-secret Worker vars and the KV /
rate-limit / cron / assets bindings, per environment.

## Why the public files are in git

Vite embeds every `VITE_*` value in the browser bundle, so none of them is a
secret — they are already published to every visitor. Committing them means:

- Workers Builds builds from a clean clone, so **the file is what the deploy
  ships**. No dashboard build variable to keep in sync, and no way for an
  environment to silently lack a value another one has.
- A fresh clone runs with no setup.
- Changing one is a reviewable diff instead of an untracked dashboard edit. No
  flexibility is lost: a build variable is a *build-time* value, so changing it
  already required a rebuild and redeploy.

A Workers Builds **build variable of the same name still overrides the file** —
vite's `loadEnv` applies `process.env` after file values. So leftover dashboard
variables keep winning until you clear them, which makes the migration safe but
means git is not the source of truth until they are gone.

## Loading order

vite 8 (`getEnvFilesForMode`) and wrangler 4 (`getDefaultEnvFiles`) use the same
order, last wins:

```
.env → .env.local → .env.<mode> → .env.<mode>.local
```

- This app keeps **one file per mode and nothing else** — no `.env`, no
  `.env.local`. A `.env.local` outranks `.env` in *every* mode, which makes it an
  excellent way to poison a production build with a localhost value.
  `test/env-templates.test.ts` fails if one appears.
- **`.dev.vars` short-circuits the `.env` chain.** Wrangler only falls back to
  `.env` files when no `.dev.vars` was loaded (`getVarsForDev`), which is what
  keeps the public and secret layers separate locally. Delete `.dev.vars` and the
  Worker starts reading `.env.*` as its secrets.
- Never create `.dev.vars.staging`. Wrangler *does* read it when
  `CLOUDFLARE_ENV=staging` — which local dev sets — and it **replaces**
  `.dev.vars` rather than merging. That is why the push files are `.secrets.<env>`.

## Public variables

Full per-variable notes live in the three committed files. Values by environment:

| Variable | dev | staging | production |
| -------- | --- | ------- | ---------- |
| `VITE_SITE_URL` | `localhost:5173` | `dev.umamin.link` | `www.umamin.app` |
| `VITE_VERIFIED_USERS` | `joshxfi` | `joshxfi` | `josh,umamin,hyamero` |
| `VITE_R2_PUBLIC_URL` | dev CDN | dev CDN | prod CDN |
| `VITE_VAPID_PUBLIC_KEY` | dev pair | dev pair | own pair |
| `VITE_SOCIAL_UNDER_MAINTENANCE` | `false` | `false` | `false` |
| `VITE_GTM_ID` | — | — | `GTM-WLRTRLC7` |
| `VITE_POSTHOG_PROJECT_TOKEN` | — | set | set |
| `VITE_POSTHOG_HOST` | set | set | set |

All three files must carry the same key set — the test enforces it, because a key
present in one environment and missing from another is exactly how a feature ends
up silently off in one of them.

`VITE_APP_VERSION` is not an env variable: `vite.config.ts` derives it from the
top `CHANGELOG.md` heading and `define`s it at build time.

## Secrets

`Secrets` in `src/server-lib/env.ts` is the source of truth for the list;
`.dev.vars.example` is the template. Every consumer fails closed or no-ops when
its secret is absent, so a partial file still boots — the feature is just off.

To change what a deployed environment holds, edit `.secrets.<env>` and push:

```bash
pnpm --filter=web secrets:staging --dry-run   # print the plan, send nothing
pnpm --filter=web secrets:staging
pnpm --filter=web secrets:production
```

The script (`scripts/push-secrets.mjs`) **skips blank values**. Plain
`wrangler secret bulk` does not: it stores a blank as an empty string, so a
half-filled file overwrites live secrets with nothing. Deleting stays deliberate:

```bash
wrangler secret delete <NAME> --name <worker>
```

It also targets workers by **name**, not `--env`, because `wrangler.jsonc`'s
staging block is named `umamin-web` while the worker actually serving
dev.umamin.link is the top-level `umamin-web-dev` (`umamin-web` is an abandoned
stub from a single `--env staging` deploy). Reconciling that is worth doing.

To read what Cloudflare currently holds:

```bash
wrangler secret list --name umamin-web-dev
wrangler secret list --name umamin-web-production
```

### Production rejects a secret write unless its latest version is deployed

`wrangler secret put|bulk|delete` on `umamin-web-production` fails with **10215**
whenever the newest *version* of the worker is not the one serving traffic — the
guard exists so a secret edit can't drag an undeployed version live. The failure
is not a permissions problem, and retrying never clears it.

That is what actually produced the "present but empty" secret this doc used to
list: a push created version `efe892a9` (2026-08-24), nobody deployed it, and
`wrangler secret list` — which reads the **deployed** version — kept reporting a
set that didn't match. The two commands answer different questions:

```bash
wrangler secret list --name umamin-web-production            # deployed version
wrangler versions secret list --name umamin-web-production   # latest version
```

To write without deploying, use `wrangler versions secret <put|delete>`: it mints
a new version and leaves traffic alone, and the next real deploy inherits it.
Check both lists after any production secret change — agreement is the only proof
the write landed where the running worker will see it.

### Current state

| Variable | staging | production |
| -------- | ------- | ---------- |
| `TURSO_CONNECTION_URL`, `TURSO_AUTH_TOKEN` | set | set |
| `AES_256_GCM_KEY` | set | set |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | set | set |
| `GOOGLE_NATIVE_CLIENT_IDS` | set | set |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_BUNDLE_ID` | **not set** | **not set** |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | set | set |
| `VAPID_SUBJECT` | **not set** | **not set** |
| `EXPO_ACCESS_TOKEN` | **not set** | **not set** |
| `R2_*` (5) | set | set |
| `MODERATOR_USERS` | set | set |
| `TYPESAFE_AI_API_KEY` | ? | ? |

### Native app push

`EXPO_ACCESS_TOKEN` is an access token from the Expo account that owns the
app's EAS project. `server-lib/expo-push.ts` sends it as a bearer token to the
Expo push service. Expo accepts sends without it until "enhanced security for
push notifications" is turned on in the project's settings. After that, every
native push fails with `UNAUTHORIZED` and the failure is reported to PostHog.
Set the secret in both environments before turning that setting on.

Web Push and native push don't depend on each other. Without the VAPID keys
only browsers are skipped, and native devices still get pushes.

### Native app sign-in

The native app signs in through `POST /api/auth/native/google` and
`/api/auth/native/apple` (`src/api/auth/native.ts`). Each route answers 503
with the code `not_configured`, and reports to PostHog, when its secrets are
missing. Password sign-in needs neither.

- `GOOGLE_NATIVE_CLIENT_IDS` lists the OAuth client ids, comma-separated, that
  an ID token from the app may name as its audience. This is separate from
  `GOOGLE_CLIENT_ID`, which only the website's redirect flow reads. On
  Android the token names the web client the app is built with
  (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `apps/mobile/eas.json`), which is the
  same client as that environment's `GOOGLE_CLIENT_ID`. Staging lists
  `496522144815-oi6s87sebcicq76aiji8md95372nbg8l.apps.googleusercontent.com`
  and production lists
  `496522144815-tglclo54b3734tjnv4iaklbf89etmfrn.apps.googleusercontent.com`.
  An iOS build adds its iOS client id.
- `APPLE_BUNDLE_ID` is the app's bundle id (`link.umamin.app`). An Apple ID
  token must name it as its audience, and it is the client id for Apple's
  token and revoke calls.
- `APPLE_TEAM_ID` and `APPLE_KEY_ID` identify the Sign in with Apple key, and
  `APPLE_PRIVATE_KEY` holds the `.p8` file's text on one line, with each line
  break written as `\n`. The Worker signs a short-lived client secret with it
  for every call to Apple.

Account deletion uses the Apple secrets too. Without them, deleting an account
that signed in with Apple still works, but its Apple token isn't revoked and
the failure is reported.

## Domains

Production moved from `www.umamin.link` to `www.umamin.app`. Staging stays on
`dev.umamin.link`. All four production hosts (`umamin.app`, `www.umamin.app`,
`umamin.link`, `www.umamin.link`) are custom domains on
`umamin-web-production`, attached in the dashboard.

Zone redirect rules (Rules, Redirect Rules), in each zone:

- `umamin.app`: the bare domain goes to `https://www.umamin.app/` with the
  same path and query (301).
- `umamin.link`: the bare domain goes to `https://www.umamin.link/` and
  `chat.umamin.link` goes to `https://www.umamin.link/chat` (both 301). Both
  then pass through the www rule, so a browser signed in on
  `www.umamin.link` carries its session over from those links too.
- Page visits on `www.umamin.link` go to
  `https://www.umamin.link/api/session/handoff/<path>` (301), query kept.
- The www rule skips `/api/`, `/.well-known/`, `/auth/google`, `/assets/` and
  `/sw.js`:
  - The native app's link verification reads `/.well-known/assetlinks.json`
    on that host, and a redirect there turns verified links off.
  - `/api/*` keeps the handoff route and tabs that are still open working.
  - `/auth/google` lets a Google sign-in started before the switch finish on
    `www.umamin.link`. The session then moves over through the handoff.
  - `/assets/` and `/sw.js` keep an already open page and its service worker
    loading their files.

The session cookie is host-only, so `src/api/session-handoff.ts` moves a
signed-in browser over: the handoff route on `www.umamin.link` trades the
session for a one-minute, single-use ticket bound to the browser, and
`/api/session/claim` on `www.umamin.app` trades the ticket for a new session.
Without it, everyone would arrive signed out, and the site has no password
reset.

Google web sign-in returns to the host it started on
(`src/server-lib/oauth.ts`). The production OAuth client lists the callback
for both `www.umamin.app` and `www.umamin.link`. `GOOGLE_REDIRECT_URI` still
names one of them, and every other host (staging, local) uses it as set.

## Deep-link files

`public/.well-known/` holds the two files that let the native app open
`umamin.app` and `umamin.link` links. They are static assets, so their headers come from
`public/_headers`.

- `apple-app-site-association` (iOS universal links). The app id is
  `REPLACE_WITH_APPLE_TEAM_ID.link.umamin.app`. Replace the placeholder with
  the 10-character Team ID from the Apple Developer account's Membership page
  before the first iOS release. `_headers` serves the file as
  `application/json`, which Apple requires and which a file with no extension
  doesn't get by default.
- `assetlinks.json` (Android App Links). The two
  `sha256_cert_fingerprints` entries are still placeholders. The one Android
  checks for a Play install is the app signing key's SHA-256, from Play
  Console, under Test and release, App integrity, Play app signing. Add the
  upload key's SHA-256 from the same page too if you install builds signed
  with it outside Play.

Both files are shared by staging and production, because static assets are.

## Build-only secrets

`POSTHOG_CLI_API_KEY` and `POSTHOG_CLI_PROJECT_ID`, read by
`scripts/posthog-sourcemaps.mjs` from the process environment after vite exits.

They are neither public (so not `VITE_*`) nor Worker secrets (the Worker never
reads them), so they are the one thing that still belongs in the Workers Builds
dashboard, per environment. Nothing loads them from a file — a local source-map
upload needs them exported in your shell. Unset ⇒ the upload no-ops **and** vite
emits no maps.

## Known gaps

- `VAPID_SUBJECT` is typed in `Secrets` and documented, but set nowhere.
- The Team ID in `apple-app-site-association` and both fingerprints in
  `assetlinks.json` are placeholders, so neither platform verifies the app's
  deep links yet. See "Deep-link files".
- Without `TYPESAFE_AI_API_KEY` the content classifier returns no scores, so new
  posts, comments and notes stay unclassified. It logs no error, so check the
  secret list to confirm each environment holds the key.
- The four `APPLE_*` secrets are set nowhere yet, so Apple sign-in in the app
  answers `not_configured` in both environments.
