import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { callAction } from "./api";
import {
  type PushDeviceRecord,
  type PushPermission,
  parseDeviceRecord,
} from "./push-state";

// Native push plumbing: the Android channel, the permission, the Expo push
// token and the record of what this install registered. React state lives in
// src/providers/push.tsx.

const RECORD_KEY = "umamin.push";

// Expo's push service delivers to the "default" channel when the payload
// names none, so that's the one to create.
export const ANDROID_CHANNEL_ID = "default";

/** Push needs a real device (and a development build, not Expo Go). */
export const pushSupported = Device.isDevice;

export async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;
  // Android 13+ shows the permission prompt only once a channel exists.
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: "Activity",
    description: "Messages, replies, follows and your streak.",
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: "#ff00a9",
  }).catch(() => {});
}

function toPermission(
  status: Notifications.NotificationPermissionsStatus,
): PushPermission {
  if (status.granted) return "granted";
  // iOS provisional authorization delivers quietly; it still counts.
  if (status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
    return "granted";
  }
  return status.canAskAgain === false || status.status === "denied"
    ? "denied"
    : "undetermined";
}

export async function readPermission(): Promise<PushPermission> {
  try {
    return toPermission(await Notifications.getPermissionsAsync());
  } catch {
    return "undetermined";
  }
}

/** Shows the OS prompt. Call only from a deliberate tap. */
export async function requestPermission(): Promise<PushPermission> {
  await ensureAndroidChannel();
  try {
    return toPermission(await Notifications.requestPermissionsAsync());
  } catch {
    return "undetermined";
  }
}

function projectId(): string | undefined {
  const fromConfig = (
    Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  )?.eas?.projectId;
  return fromConfig ?? Constants.easConfig?.projectId ?? undefined;
}

/** The Expo push token, or null when this build can't get one. */
export async function getPushToken(): Promise<string | null> {
  const id = projectId();
  if (!id || !pushSupported) return null;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({
      projectId: id,
    });
    return data;
  } catch {
    return null;
  }
}

export async function readDeviceRecord(): Promise<PushDeviceRecord | null> {
  try {
    return parseDeviceRecord(await SecureStore.getItemAsync(RECORD_KEY));
  } catch {
    return null;
  }
}

export async function writeDeviceRecord(record: PushDeviceRecord) {
  try {
    await SecureStore.setItemAsync(RECORD_KEY, JSON.stringify(record), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch {
    // Worst case the next launch registers again.
  }
}

export function registerPushDevice(token: string) {
  return callAction<{ pushPrefs?: number }>("registerPushDeviceAction", {
    token,
    platform: Platform.OS === "ios" ? "ios" : "android",
  });
}

export function unregisterPushDevice(token: string) {
  return callAction<{ pushPrefs?: number | null }>(
    "unregisterPushDeviceAction",
    { token },
  );
}

/** The website path a tapped notification points at, if any. */
export function notificationUrl(
  notification: Notifications.Notification,
): string | null {
  const url = notification.request.content.data?.url;
  return typeof url === "string" ? url : null;
}
