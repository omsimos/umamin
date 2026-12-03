import { beforeEach, describe, expect, it, vi } from "vitest";

const getItemAsync = vi.fn();
vi.mock("expo-secure-store", () => ({
  getItemAsync: (...args: unknown[]) => getItemAsync(...args),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
}));

const { loadSession } = await import("./token-store");

const stored = JSON.stringify({ token: "session", expiresAt: 1 });

describe("loadSession", () => {
  beforeEach(() => {
    getItemAsync.mockReset();
  });

  it("keeps the person signed in when the first read fails", async () => {
    getItemAsync
      .mockRejectedValueOnce(new Error("keystore busy"))
      .mockResolvedValueOnce(stored);
    expect(await loadSession()).toEqual({ token: "session", expiresAt: 1 });
  });

  it("gives up after a second failed read", async () => {
    getItemAsync.mockRejectedValue(new Error("keystore gone"));
    expect(await loadSession()).toBeNull();
    expect(getItemAsync).toHaveBeenCalledTimes(2);
  });
});
