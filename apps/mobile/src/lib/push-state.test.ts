import { describe, expect, it } from "vitest";
import {
  parseDeviceRecord,
  pushStateFor,
  shouldAutoRegister,
} from "./push-state";

const base = {
  permission: "granted" as const,
  userId: "u1",
  token: "ExponentPushToken[a]",
  pushPrefs: 15,
  newSession: false,
};

describe("shouldAutoRegister", () => {
  it("never registers without the OS permission", () => {
    expect(
      shouldAutoRegister({ ...base, permission: "undetermined", record: null }),
    ).toBe(false);
    expect(
      shouldAutoRegister({ ...base, permission: "denied", record: null }),
    ).toBe(false);
  });

  it("respects push turned off on this device", () => {
    expect(
      shouldAutoRegister({
        ...base,
        record: { userId: "u1", token: null, enabled: false },
      }),
    ).toBe(false);
  });

  it("skips the write when the server already has this token", () => {
    expect(
      shouldAutoRegister({
        ...base,
        record: { userId: "u1", token: base.token, enabled: true },
      }),
    ).toBe(false);
  });

  it("registers a new token, a new account, or a device the server dropped", () => {
    const record = { userId: "u1", token: base.token, enabled: true };
    expect(
      shouldAutoRegister({ ...base, token: "ExponentPushToken[b]", record }),
    ).toBe(true);
    expect(shouldAutoRegister({ ...base, userId: "u2", record })).toBe(true);
    expect(shouldAutoRegister({ ...base, pushPrefs: 0, record })).toBe(true);
    expect(shouldAutoRegister({ ...base, record: null })).toBe(true);
  });

  it("registers again for a new session, unless push is off here", () => {
    expect(
      shouldAutoRegister({
        ...base,
        newSession: true,
        record: { userId: "u1", token: base.token, enabled: true },
      }),
    ).toBe(true);
    expect(
      shouldAutoRegister({
        ...base,
        newSession: true,
        record: { userId: "u1", token: null, enabled: false },
      }),
    ).toBe(false);
  });

  it("lets another account register even if the last one opted out", () => {
    expect(
      shouldAutoRegister({
        ...base,
        userId: "u2",
        record: { userId: "u1", token: null, enabled: false },
      }),
    ).toBe(true);
  });
});

describe("pushStateFor", () => {
  const record = { userId: "u1", token: "t", enabled: true };

  it("is on only when this install is registered for this account", () => {
    expect(
      pushStateFor({
        supported: true,
        permission: "granted",
        record,
        userId: "u1",
        pushPrefs: 15,
      }),
    ).toBe("on");
    expect(
      pushStateFor({
        supported: true,
        permission: "granted",
        record,
        userId: "u2",
        pushPrefs: 15,
      }),
    ).toBe("off");
    expect(
      pushStateFor({
        supported: true,
        permission: "granted",
        record,
        userId: "u1",
        pushPrefs: 0,
      }),
    ).toBe("off");
  });

  it("reports denied, unsupported and loading", () => {
    expect(
      pushStateFor({
        supported: true,
        permission: "denied",
        record,
        userId: "u1",
        pushPrefs: 15,
      }),
    ).toBe("denied");
    expect(
      pushStateFor({
        supported: false,
        permission: "granted",
        record,
        userId: "u1",
        pushPrefs: 15,
      }),
    ).toBe("unsupported");
    expect(
      pushStateFor({
        supported: true,
        permission: null,
        record,
        userId: "u1",
        pushPrefs: 15,
      }),
    ).toBe("loading");
  });
});

describe("parseDeviceRecord", () => {
  it("rejects garbage and keeps a valid record", () => {
    expect(parseDeviceRecord(null)).toBeNull();
    expect(parseDeviceRecord("{")).toBeNull();
    expect(parseDeviceRecord('{"userId":1}')).toBeNull();
    expect(
      parseDeviceRecord('{"userId":"u1","token":"t","enabled":true}'),
    ).toEqual({ userId: "u1", token: "t", enabled: true });
  });
});
