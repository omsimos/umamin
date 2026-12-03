import { env, SELF } from "cloudflare:test";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { dmSocketApp } from "../src/api/dm-socket";
import { CLOSE } from "../src/lib/dm/protocol";
import type { AppBindings } from "../src/server-lib/context";

// The happy path needs a session and Turso, which the workerd pool can't run;
// test/dm-room.worker.test.ts drives the room with the headers this route sets.
// These cover the refusals that happen before any database work.

const ORIGIN = "https://chat.test";

function closeCode(res: Response): Promise<number> {
  const ws = res.webSocket;
  if (!ws) throw new Error(`expected a webSocket, got ${res.status}`);
  ws.accept();
  return new Promise((resolve) =>
    ws.addEventListener("close", (e) => resolve(e.code), { once: true }),
  );
}

describe("dm socket route", () => {
  it("requires a websocket upgrade", async () => {
    const res = await SELF.fetch(`${ORIGIN}/api/dm/socket/someone`);
    expect(res.status).toBe(426);
  });

  it("refuses a cross-site upgrade", async () => {
    const res = await SELF.fetch(`${ORIGIN}/api/dm/socket/someone`, {
      headers: {
        Upgrade: "websocket",
        Origin: "https://evil.test",
        Host: "chat.test",
      },
    });
    expect(res.status).toBe(403);
  });

  it("closes a signed-out socket as unauthorized", async () => {
    const res = await SELF.fetch(`${ORIGIN}/api/dm/socket/someone`, {
      headers: { Upgrade: "websocket", Origin: ORIGIN, Host: "chat.test" },
    });
    expect(await closeCode(res)).toBe(CLOSE.UNAUTHORIZED);
  });

  // The native app sends no Origin and authenticates with a bearer header.
  // Resolving a bearer token needs Turso, so the session answer is stubbed as
  // "no such session": reaching the unauthorized close means the request got
  // past the Origin gate.
  describe("from the native app", () => {
    function app() {
      return new Hono<AppBindings>()
        .use("*", async (c, next) => {
          c.set("getSession", async () => ({
            session: null,
            user: null,
            source: null,
          }));
          await next();
        })
        .route("/api", dmSocketApp);
    }

    function upgrade(headers: Record<string, string>) {
      return app().fetch(
        new Request(`${ORIGIN}/api/dm/socket/someone`, {
          headers: { Upgrade: "websocket", Host: "chat.test", ...headers },
        }),
        env as never,
      );
    }

    it("accepts a bearer upgrade without an Origin", async () => {
      const res = await upgrade({ Authorization: "Bearer app-token" });
      expect(await closeCode(res)).toBe(CLOSE.UNAUTHORIZED);
    });

    it("still refuses a cookie upgrade from a foreign Origin", async () => {
      const res = await upgrade({
        Cookie: "session=tok",
        Origin: "https://evil.test",
      });
      expect(res.status).toBe(403);
    });

    it("still refuses a cookie upgrade without an Origin", async () => {
      const res = await upgrade({ Cookie: "session=tok" });
      expect(res.status).toBe(403);
    });
  });
});
