import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApi, getJson, postJson } from "./api";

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

  it("keeps a newer session when an older token's request answers 401", async () => {
    let current = "old-session";
    configureApi({ token: () => current, onUnauthorized });
    let answer!: (res: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    const pending = postJson("/api/actions/followUserAction", {});
    // A password change hands back a new token while this request is out.
    current = "new-session";
    answer(
      new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );
    await pending;
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("getJson", () => {
  const onUnauthorized = vi.fn();

  beforeEach(() => {
    onUnauthorized.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("signs out when the server rejects the current session", async () => {
    configureApi({ token: () => "session", onUnauthorized });
    respond(401, { error: "Unauthorized" });
    await expect(getJson("/api/me")).rejects.toThrow();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("keeps a newer session when an older token's read answers 401", async () => {
    let current = "old-session";
    configureApi({ token: () => current, onUnauthorized });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        // Another sign-in finishes while this read is out.
        current = "new-session";
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    await expect(getJson("/api/me")).rejects.toThrow();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
