import { useQuery } from "@tanstack/react-query";
import type {
  CurrentUserData,
  CurrentUserResponse,
} from "@umamin/contracts/types";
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
import { callAction, configureApi, getJson } from "@/lib/api";
import { clearUserState } from "@/lib/query-client";
import { qk } from "@/lib/query-keys";
import {
  clearSession,
  loadSession,
  saveSession,
  type StoredSession,
} from "@/lib/token-store";

export type AuthStatus = "loading" | "signedOut" | "signedIn";

/** What the native auth routes return on success. */
export type NativeAuthSuccess = { token: string; expiresAt: number };

type SignOutHook = () => Promise<void> | void;

type AuthApi = {
  status: AuthStatus;
  signIn: (session: NativeAuthSuccess) => Promise<void>;
  /** Signs out on the server (best effort) and clears local state. */
  signOut: () => Promise<void>;
  /**
   * Run before sign-out completes, while the token is still valid. Push
   * registration uses it to send its token with the logout call, and Google
   * sign-in to clear its cached account. Returns an unregister function.
   */
  addSignOutHook: (hook: SignOutHook) => () => void;
  /** Extra fields for the logout call, e.g. `{ pushToken }`. */
  setLogoutPayload: (payload: Record<string, unknown>) => void;
  /**
   * The current session token, for transports that can't go through
   * src/lib/api.ts, like the DM WebSocket's upgrade headers.
   */
  getToken: () => string | null;
  /**
   * Goes up each time a session starts (a stored one loading at launch, a
   * sign-in, a password change's new token). Push registration keys on it,
   * since the server drops a device when the session that registered it ends.
   */
  sessionNumber: number;
};

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [sessionNumber, setSessionNumber] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const hooksRef = useRef(new Set<SignOutHook>());
  const logoutPayloadRef = useRef<Record<string, unknown>>({});

  const resetLocal = useCallback(async () => {
    tokenRef.current = null;
    await clearSession();
    clearUserState();
    setStatus("signedOut");
  }, []);

  useEffect(() => {
    configureApi({
      token: () => tokenRef.current,
      // Any 401 on a bearer request: the session is gone server-side.
      onUnauthorized: () => {
        if (tokenRef.current) void resetLocal();
      },
    });
    let cancelled = false;
    void loadSession().then((stored: StoredSession | null) => {
      if (cancelled) return;
      if (__DEV__ && !stored) console.warn("No stored session at launch");
      tokenRef.current = stored?.token ?? null;
      if (stored) setSessionNumber((n) => n + 1);
      setStatus(stored ? "signedIn" : "signedOut");
    });
    return () => {
      cancelled = true;
    };
  }, [resetLocal]);

  const signIn = useCallback(async (session: NativeAuthSuccess) => {
    await saveSession(session);
    tokenRef.current = session.token;
    clearUserState();
    setSessionNumber((n) => n + 1);
    setStatus("signedIn");
  }, []);

  const signOut = useCallback(async () => {
    if (tokenRef.current) {
      for (const hook of hooksRef.current) {
        try {
          await hook();
        } catch {
          // A failing hook must never keep someone signed in.
        }
      }
      await callAction("logout", logoutPayloadRef.current);
    }
    logoutPayloadRef.current = {};
    await resetLocal();
  }, [resetLocal]);

  const addSignOutHook = useCallback((hook: SignOutHook) => {
    hooksRef.current.add(hook);
    return () => {
      hooksRef.current.delete(hook);
    };
  }, []);

  const setLogoutPayload = useCallback((payload: Record<string, unknown>) => {
    logoutPayloadRef.current = { ...logoutPayloadRef.current, ...payload };
  }, []);

  const getToken = useCallback(() => tokenRef.current, []);

  const api = useMemo(
    () => ({
      status,
      signIn,
      signOut,
      addSignOutHook,
      setLogoutPayload,
      getToken,
      sessionNumber,
    }),
    [
      status,
      signIn,
      signOut,
      addSignOutHook,
      setLogoutPayload,
      getToken,
      sessionNumber,
    ],
  );

  return <AuthContext value={api}>{children}</AuthContext>;
}

export function useAuth(): AuthApi {
  const api = use(AuthContext);
  if (!api) throw new Error("useAuth must be used inside AuthProvider");
  return api;
}

function meQuery(status: AuthStatus) {
  return {
    queryKey: qk.me,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      getJson<CurrentUserResponse>("/api/me", signal),
    enabled: status === "signedIn",
    staleTime: 60_000,
  };
}

/** The signed-in user from /api/me, shared by every screen. */
export function useMe() {
  const { status } = useAuth();
  const query = useQuery(meQuery(status));
  const user: CurrentUserData | undefined = query.data?.user;
  return { ...query, user };
}

/**
 * Just the signed-in user, for list rows and anything else drawn many times.
 * useMe hands back every query field, so each /api/me refetch re-renders its
 * callers twice (fetch start and end) even when the user didn't change. This
 * re-renders only when the user's data does.
 */
export function useMeUser(): CurrentUserData | undefined {
  const { status } = useAuth();
  return useQuery({ ...meQuery(status), notifyOnChangeProps: ["data"] }).data
    ?.user;
}
