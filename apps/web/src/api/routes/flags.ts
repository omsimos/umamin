import { Hono } from "hono";
import type { AppBindings } from "../../server-lib/context";
import {
  isDmEnabled,
  isModerationEnforced,
  isUmaminChatEnabled,
} from "../../server-lib/flags";
import { withPrivateRead } from "../../server-lib/read-route";

// PRIVATE, never cached. /flags carries only global switches and needs no
// session, so no page waits on a per-user PostHog lookup for them.
export const flagsRoutes = new Hono<AppBindings>().get(
  "/flags",
  withPrivateRead("resolving feature flags", async (c) => {
    const [contentModeration, chat, dm] = await Promise.all([
      isModerationEnforced(c.env),
      isUmaminChatEnabled(c.env),
      isDmEnabled(c.env),
    ]);
    return { contentModeration, chat, dm };
  }),
);
