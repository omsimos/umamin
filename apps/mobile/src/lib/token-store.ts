import * as SecureStore from "expo-secure-store";

// The session token is the only credential the app holds. It goes in the
// Keychain / Android Keystore, never AsyncStorage, and is readable only while
// the device is unlocked.
const KEY = "umamin.session";

export type StoredSession = { token: string; expiresAt: number };

export async function loadSession(): Promise<StoredSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.token !== "string") return null;
    // The server slides the expiry forward on use without telling the client,
    // so a past expiresAt doesn't prove the token is dead. The first 401
    // decides that.
    return { token: parsed.token, expiresAt: Number(parsed.expiresAt) || 0 };
  } catch {
    return null;
  }
}

export async function saveSession(session: StoredSession) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearSession() {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Nothing stored.
  }
}
