import { Hono } from "hono";
import { type AppBindings, sessionContext } from "../server-lib/context";
import { actionsApp } from "./actions";
import { nativeAuthApp } from "./auth/native";
import { chatSocketApp } from "./chat-socket";
import { dmSocketApp } from "./dm-socket";
import { readsApp } from "./routes";
import { webhooksApp } from "./webhooks";

// Sub-app mounted at /api by the outer server. `sessionContext` attaches the
// lazy, memoized session resolver every action()/read handler relies on.
export const apiApp = new Hono<AppBindings>()
  .use("*", sessionContext())
  .get("/health", (c) => c.json({ ok: true }))
  .route("/", chatSocketApp)
  .route("/", dmSocketApp)
  .route("/", readsApp)
  .route("/", actionsApp)
  // The native app's sign-in, at /api/auth/native/{login,signup,google,apple}.
  .route("/auth/native", nativeAuthApp)
  .route("/", webhooksApp);

export type ApiApp = typeof apiApp;
export type { ActionsType } from "./actions";
export type { ReadsApp } from "./routes";
