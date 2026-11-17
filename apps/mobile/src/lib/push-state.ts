// Pure push bookkeeping, kept apart from src/lib/push.ts so it can be tested
// without the native modules.

export type PushPermission = "granted" | "denied" | "undetermined";

/**
 * What this install last told the server, saved in SecureStore. `enabled`
 * false means the person turned push off here, which must survive restarts:
 * the OS permission stays granted, so without it the next launch would
 * register the device again.
 */
export type PushDeviceRecord = {
  userId: string;
  token: string | null;
  enabled: boolean;
};

export type PushState = "loading" | "unsupported" | "denied" | "off" | "on";

export function parseDeviceRecord(raw: string | null): PushDeviceRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PushDeviceRecord>;
    if (typeof value.userId !== "string" || typeof value.enabled !== "boolean")
      return null;
    return {
      userId: value.userId,
      token: typeof value.token === "string" ? value.token : null,
      enabled: value.enabled,
    };
  } catch {
    return null;
  }
}

/**
 * Whether to register this device without asking. Only when the OS already
 * allows notifications (the prompt itself is shown from the Activity tab or
 * settings), the person hasn't turned push off here, and the server might not
 * have this device for the current session: a session this process hasn't
 * registered yet (the server drops a device when its session ends, e.g. after
 * a password change), a new token, a different account, or pushPrefs 0, which
 * the server sets once the account has no devices left.
 */
export function shouldAutoRegister(input: {
  permission: PushPermission;
  record: PushDeviceRecord | null;
  userId: string;
  token: string;
  pushPrefs: number;
  newSession: boolean;
}): boolean {
  const { permission, record, userId, token, pushPrefs, newSession } = input;
  if (permission !== "granted") return false;
  if (!record || record.userId !== userId) return true;
  if (!record.enabled) return false;
  return newSession || record.token !== token || pushPrefs === 0;
}

/** The settings switch: on only when this install is registered for this account. */
export function pushStateFor(input: {
  supported: boolean;
  permission: PushPermission | null;
  record: PushDeviceRecord | null;
  userId: string | undefined;
  pushPrefs: number | undefined;
}): PushState {
  const { supported, permission, record, userId, pushPrefs } = input;
  if (!supported) return "unsupported";
  if (permission === null || userId === undefined || pushPrefs === undefined)
    return "loading";
  if (permission === "denied") return "denied";
  const registered =
    permission === "granted" &&
    !!record &&
    record.userId === userId &&
    record.enabled &&
    !!record.token;
  return registered && pushPrefs !== 0 ? "on" : "off";
}
