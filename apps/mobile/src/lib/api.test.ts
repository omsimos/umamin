import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi, postJson } from "./api";

function respond(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
    ),
  );
}

describe("postJson", () => {
  const onUnauthorized = vi.fn();

  beforeEach(() => {
    onUnauthorized.mockReset();
    configureApi({ token: () => "session", onUnauthorized });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("signs out when the server rejects the session", async () => {
    respond(401, { error: "Unauthorized" });
    await postJson("/api/actions/followUserAction", {});
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("keeps the session when a provider token is rejected while linking", async () => {
    respond(401, { error: "That sign-in expired.", code: "invalid_token" });
    const res = await postJson("/api/auth/native/google", {
      intent: "link",
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(res).toEqual({
      error: "That sign-in expired.",
      code: "invalid_token",
    });
  });

  it("signs out on a native route's unauthorized code", async () => {
    respond(401, { error: "Log in again.", code: "unauthorized" });
    await postJson("/api/auth/native/apple", { intent: "link" });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
