import { useQueryClient } from "@tanstack/react-query";
import type { CurrentUserResponse } from "@umamin/contracts/types";
import * as Notifications from "expo-notifications";
import { type Href, router } from "expo-router";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, AppState, Linking } from "react-native";
import { useToast } from "@/components/ui";
import { actionError } from "@/lib/api";
import { appRouteForUrl } from "@/lib/deep-link";
import {
  ensureAndroidChannel,
  getPushToken,
  notificationUrl,
  pushSupported,
  readDeviceRecord,
  readPermission,
  registerPushDevice,
  requestPermission,
  unregisterPushDevice,
  writeDeviceRecord,
} from "@/lib/push";
import {
  type PushDeviceRecord,
  type PushPermission,
  type PushState,
  pushStateFor,
  shouldAutoRegister,
} from "@/lib/push-state";
import { qk } from "@/lib/query-keys";
import { useAuth, useMe } from "@/providers/auth";

// Foreground pushes still show as a banner: the in-app badge alone is easy to
// miss, and the tap routes the same way as from the background.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

type PushApi = {
  state: PushState;
  pending: boolean;
  /** Asks for the OS permission if needed, then registers this device. */
  enable: () => Promise<boolean>;
  disable: () => Promise<boolean>;
};

const PushContext = createContext<PushApi | null>(null);

function openNotificationRoute(url: string | null) {
  const route = appRouteForUrl(url);
  if (route) router.push(route as Href);
}

/**
 * Mounted once in the signed-in layout. Registers this device when the OS
 * already allows notifications, keeps the server's token current, routes
 * notification taps (including the one that launched the app) and hands the
 * token to logout so signing out removes the device.
 */
export function PushProvider({ children }: { children: ReactNode }) {
  const { addSignOutHook, setLogoutPayload, sessionNumber } = useAuth();
  // The session this process last registered the device for.
  const registeredSessionRef = useRef<number | null>(null);
  const { user } = useMe();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [record, setRecord] = useState<PushDeviceRecord | null | undefined>(
    undefined,
  );
  const [pending, setPending] = useState(false);
  // Listeners and the sign-out hook read the latest record without
  // re-subscribing on every change.
  const recordRef = useRef(record);
  useEffect(() => {
    recordRef.current = record;
  }, [record]);
  const busyRef = useRef(false);

  const userId = user?.id;
  const pushPrefs = user?.pushPrefs;

  const saveRecord = useCallback(
    async (next: PushDeviceRecord) => {
      setRecord(next);
      await writeDeviceRecord(next);
      setLogoutPayload({
        pushToken: next.enabled && next.token ? next.token : undefined,
      });
    },
    [setLogoutPayload],
  );

  const patchPushPrefs = useCallback(
    (prefs: number | null | undefined) => {
      if (typeof prefs !== "number") {
        void queryClient.invalidateQueries({ queryKey: qk.me });
        return;
      }
      queryClient.setQueryData<CurrentUserResponse>(qk.me, (current) =>
        current?.user
          ? { ...current, user: { ...current.user, pushPrefs: prefs } }
          : current,
      );
    },
    [queryClient],
  );

  const register = useCallback(
    async (token: string, uid: string): Promise<string | null> => {
      const res = await registerPushDevice(token);
      const error = actionError(res);
      if (error) return error;
      await saveRecord({ userId: uid, token, enabled: true });
      registeredSessionRef.current = sessionNumber;
      patchPushPrefs("pushPrefs" in res ? res.pushPrefs : undefined);
      return null;
    },
    [saveRecord, patchPushPrefs, sessionNumber],
  );

  // Channel, permission and the saved record, once.
  useEffect(() => {
    let active = true;
    void ensureAndroidChannel();
    void Promise.all([readPermission(), readDeviceRecord()]).then(
      ([perm, saved]) => {
        if (!active) return;
        setPermission(perm);
        setRecord(saved);
        if (saved?.enabled && saved.token) {
          setLogoutPayload({ pushToken: saved.token });
        }
      },
    );
    // Permission can change in the OS settings while the app is backgrounded.
    const sub = AppState.addEventListener("change", (status) => {
      if (status === "active") void readPermission().then(setPermission);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [setLogoutPayload]);

  // Register without a prompt when the OS already allows it.
  useEffect(() => {
    if (!pushSupported || permission !== "granted" || record === undefined)
      return;
    if (!userId || pushPrefs === undefined || busyRef.current) return;
    let cancelled = false;
    busyRef.current = true;
    void (async () => {
      try {
        const token = await getPushToken();
        if (!token || cancelled) return;
        if (
          shouldAutoRegister({
            permission,
            record,
            userId,
            token,
            pushPrefs,
            newSession: registeredSessionRef.current !== sessionNumber,
          })
        ) {
          await register(token, userId);
        }
      } finally {
        busyRef.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [permission, record, userId, pushPrefs, sessionNumber, register]);

  // A rotated token must replace the old one on the server.
  useEffect(() => {
    if (!pushSupported || !userId) return;
    const sub = Notifications.addPushTokenListener(() => {
      const current = recordRef.current;
      if (!current?.enabled || current.userId !== userId) return;
      void getPushToken().then((token) => {
        if (token && token !== current.token) void register(token, userId);
      });
    });
    return () => sub.remove();
  }, [userId, register]);

  // Signing out removes the device server-side (through the logout payload),
  // so forget the token but keep an opt-out.
  useEffect(
    () =>
      addSignOutHook(async () => {
        const current = recordRef.current;
        if (current) await writeDeviceRecord({ ...current, token: null });
        await Notifications.setBadgeCountAsync(0).catch(() => {});
      }),
    [addSignOutHook],
  );

  // Taps, including the one that cold-started the app (Expo Router pattern
  // from the expo-notifications docs).
  useEffect(() => {
    const last = Notifications.getLastNotificationResponse();
    if (last?.notification) {
      openNotificationRoute(notificationUrl(last.notification));
      Notifications.clearLastNotificationResponse();
    }
    const tap = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        openNotificationRoute(notificationUrl(response.notification));
        Notifications.clearLastNotificationResponse();
      },
    );
    const received = Notifications.addNotificationReceivedListener(
      (notification) => {
        void queryClient.invalidateQueries({ queryKey: qk.notifications });
        if (notificationUrl(notification)?.startsWith("/inbox")) {
          void queryClient.invalidateQueries({ queryKey: ["messages"] });
        }
      },
    );
    return () => {
      tap.remove();
      received.remove();
    };
  }, [queryClient]);

  const enable = useCallback(async () => {
    if (!userId || pending) return false;
    setPending(true);
    try {
      let perm = await readPermission();
      if (perm !== "granted") perm = await requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        if (perm === "denied") {
          Alert.alert(
            "Notifications are off for Umamin",
            "Turn them on in Settings to get pushes for messages and replies.",
            [
              { text: "Not now", style: "cancel" },
              {
                text: "Open Settings",
                onPress: () => void Linking.openSettings(),
              },
            ],
          );
        }
        return false;
      }
      const token = await getPushToken();
      if (!token) {
        toast.show("Couldn't turn on notifications on this device.", "error");
        return false;
      }
      const error = await register(token, userId);
      if (error) {
        toast.show(error, "error");
        return false;
      }
      toast.show("Notifications are on.", "success");
      return true;
    } finally {
      setPending(false);
    }
  }, [userId, pending, register, toast]);

  const disable = useCallback(async () => {
    if (!userId || pending) return false;
    setPending(true);
    try {
      const token = recordRef.current?.token ?? (await getPushToken());
      if (token) {
        const res = await unregisterPushDevice(token);
        const error = actionError(res);
        if (error) {
          toast.show(error, "error");
          return false;
        }
        // Opt-out first: pushPrefs dropping to 0 alone would read as a
        // device the server lost and register it again.
        await saveRecord({ userId, token: null, enabled: false });
        patchPushPrefs("pushPrefs" in res ? res.pushPrefs : undefined);
      } else {
        await saveRecord({ userId, token: null, enabled: false });
      }
      toast.show("Notifications are off.");
      return true;
    } finally {
      setPending(false);
    }
  }, [userId, pending, saveRecord, patchPushPrefs, toast]);

  const state = pushStateFor({
    supported: pushSupported,
    permission: record === undefined ? null : permission,
    record: record ?? null,
    userId,
    pushPrefs,
  });

  const api = useMemo(
    () => ({ state, pending, enable, disable }),
    [state, pending, enable, disable],
  );

  return <PushContext value={api}>{children}</PushContext>;
}

export function usePush(): PushApi {
  const api = use(PushContext);
  if (!api) throw new Error("usePush must be used inside PushProvider");
  return api;
}
