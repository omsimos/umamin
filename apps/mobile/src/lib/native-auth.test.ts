import { registerSchema } from "@umamin/contracts/schema";
import { describe, expect, it } from "vitest";
import {
  describeAuthFailure,
  fieldErrors,
  isSuspendedMessage,
  readNativeSession,
  SUSPENDED_FALLBACK,
} from "./native-auth";

describe("readNativeSession", () => {
  it("reads epoch milliseconds and ISO dates", () => {
    expect(
      readNativeSession({ token: "t", expiresAt: 1_700_000_000_000 }),
    ).toEqual({ token: "t", expiresAt: 1_700_000_000_000 });
    expect(
      readNativeSession({ token: "t", expiresAt: "2026-01-02T00:00:00.000Z" }),
    ).toEqual({ token: "t", expiresAt: Date.UTC(2026, 0, 2) });
  });

  it("keeps a token whose expiry it can't read", () => {
    expect(readNativeSession({ token: "t", expiresAt: "soon" })).toEqual({
      token: "t",
      expiresAt: 0,
    });
  });

  it("rejects responses without a token", () => {
    expect(readNativeSession({ success: true })).toBeNull();
    expect(readNativeSession({ token: "" })).toBeNull();
    expect(readNativeSession(null)).toBeNull();
  });
});

describe("describeAuthFailure", () => {
  it("keeps the suspension reason from a password login", () => {
    const error = "Your account has been suspended. Reason: spam";
    expect(describeAuthFailure({ error })).toEqual({
      message: error,
      code: "banned",
      suspended: true,
    });
  });

  it("falls back to the /banned copy for a bare banned code", () => {
    const out = describeAuthFailure({ error: "banned" }, "apple");
    expect(out.suspended).toBe(true);
    expect(out.message).toBe(SUSPENDED_FALLBACK);
  });

  it("recognizes no_account as a bare code, a code field or the website copy", () => {
    expect(describeAuthFailure({ error: "no_account" }).code).toBe(
      "no_account",
    );
    expect(
      describeAuthFailure({ error: "Nope", code: "no_account" }).code,
    ).toBe("no_account");
    expect(
      describeAuthFailure({
        error: "That Google account isn't linked to an Umamin account.",
      }).code,
    ).toBe("no_account");
  });

  it("names the provider when it writes the message for a code", () => {
    expect(
      describeAuthFailure({ error: "no_account" }, "apple").message,
    ).toMatch(/Apple/);
  });

  it("passes other messages through untouched", () => {
    expect(
      describeAuthFailure({ error: "Incorrect username or password" }),
    ).toEqual({
      message: "Incorrect username or password",
      code: null,
      suspended: false,
    });
  });
});

describe("isSuspendedMessage", () => {
  it("only matches the server's suspension sentence", () => {
    expect(isSuspendedMessage("Your account has been suspended.")).toBe(true);
    expect(isSuspendedMessage("Your access has been blocked.")).toBe(false);
    expect(isSuspendedMessage(undefined)).toBe(false);
  });
});

describe("fieldErrors", () => {
  it("maps the register schema's mismatch to confirmPassword", () => {
    const parsed = registerSchema.safeParse({
      username: "umamin",
      password: "longenough1",
      confirmPassword: "different11",
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrors(parsed.error.issues)).toEqual({
      confirmPassword: "Password does not match",
    });
  });

  it("keeps the first message for each field", () => {
    expect(
      fieldErrors([
        { path: ["username"], message: "first" },
        { path: ["username"], message: "second" },
        { path: [], message: "form-level" },
      ]),
    ).toEqual({ username: "first" });
  });
});

describe("describeAuthFailure with native route codes", () => {
  it("treats the native suspended code as a suspension", () => {
    const failure = describeAuthFailure({
      error: "Contact support.",
      code: "suspended",
    });
    expect(failure.suspended).toBe(true);
    expect(failure.code).toBe("banned");
    expect(failure.message).toBe("Contact support.");
  });
});
