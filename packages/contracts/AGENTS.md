# @umamin/contracts

Types, zod schemas and pure helpers that `apps/web` and `apps/mobile` share.
The mobile app talks to the same Hono API as the website, so it needs the same
response types, input limits and display rules (streak tiers, poll math,
notification copy, the DM frame protocol). Consumers import the TypeScript
sources directly; there is no build step.

```sh
pnpm --filter=@umamin/contracts test
pnpm --filter=@umamin/contracts check-types
```

## Rules

- Everything here must run in a Worker, a browser and React Native. No
  `import.meta.env`, no `window` or `document`, no Node built-ins, no React,
  no database client. Browser-only helpers stay in `apps/web` (see
  `apps/web/src/lib/post-images.ts` for the pattern).
- `@umamin/db` is a dev dependency, used only through `import type`. A value
  import would pull the libSQL client into the mobile bundle.
- `apps/web/src/lib/<name>.ts` re-exports `@umamin/contracts/<name>` for each
  file that moved here, so web imports stay as they were. Import from the
  package in new code.
- `chat/*` is here because the DM protocol builds on its frame helpers, not
  because the mobile app has Umamin Chat. It doesn't.
- A breaking change to `dm/protocol.ts` must bump the protocol version the way
  `apps/web/AGENTS.md` describes, because installed apps update later than the
  website.
