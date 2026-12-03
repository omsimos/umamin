import type { PushDevicePlatform } from "@umamin/db/schema/push-device";

// Native push devices, registered through registerPushDeviceAction.

export const PUSH_DEVICE_PLATFORMS = [
  "ios",
  "android",
] as const satisfies readonly PushDevicePlatform[];

export const MAX_EXPO_PUSH_TOKEN_LENGTH = 255;

// The two shapes expo-notifications hands out. Same check as expo-server-sdk's
// isExpoPushToken, minus the bare-UUID form, which only very old SDKs issued.
const EXPO_PUSH_TOKEN_RE = /^Expo(?:nent)?PushToken\[[^[\]\s]+\]$/;

export function isExpoPushToken(value: string): boolean {
  return (
    value.length <= MAX_EXPO_PUSH_TOKEN_LENGTH && EXPO_PUSH_TOKEN_RE.test(value)
  );
}

/**
 * The `data` object on every native push. `url` is the same path the web push
 * opens (`/post/abc`, `/inbox/chats/alice`, `/notes`), and the app routes it.
 * `tag` groups repeats of one event, like the web push's tag.
 */
export interface NativePushData {
  url: string;
  tag: string;
}
