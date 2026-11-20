import type * as GoogleSignInModule from "@react-native-google-signin/google-signin";
import * as AppleAuthentication from "expo-apple-authentication";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Crypto from "expo-crypto";
import { useEffect } from "react";
import { Platform } from "react-native";
import { useAuth } from "@/providers/auth";
import { isActionError, postJson } from "./api";
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from "./config";
import {
  type AuthFailure,
  describeAuthFailure,
  type NativeAuthIntent,
  type NativeSession,
  readNativeSession,
  type SocialProvider,
} from "./native-auth";

export type SocialAuthResult =
  | { status: "cancelled" }
  | { status: "signedIn"; session: NativeSession }
  | { status: "linked" }
  | { status: "error"; failure: AuthFailure };

function failed(provider: SocialProvider, message?: string): SocialAuthResult {
  return {
    status: "error",
    failure: describeAuthFailure(
      message ? { error: message } : { error: "failed" },
      provider,
    ),
  };
}

function finish(
  provider: SocialProvider,
  intent: NativeAuthIntent,
  res: unknown,
): SocialAuthResult {
  if (isActionError(res)) {
    return {
      status: "error",
      failure: describeAuthFailure(res, provider),
    };
  }
  // Linking adds an identity to the session the app already holds.
  if (intent === "link") return { status: "linked" };
  const session = readNativeSession(res);
  return session ? { status: "signedIn", session } : failed(provider);
}

// ── Google ──────────────────────────────────────────────────────────────────

// Expo Go doesn't include Google Sign-In's native module, and importing it
// there crashes the app on launch. Load it only in a real build, so the app
// still opens in Expo Go with the Google button hidden.
const google: typeof GoogleSignInModule | null =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient
    ? null
    : (require("@react-native-google-signin/google-signin") as typeof GoogleSignInModule);

/**
 * False when this build has no client ids, or runs in Expo Go, so screens
 * hide the button.
 */
export const googleSignInAvailable =
  !!google &&
  !!GOOGLE_WEB_CLIENT_ID &&
  (Platform.OS !== "ios" || !!GOOGLE_IOS_CLIENT_ID);

let googleConfigured = false;

function configureGoogle() {
  if (googleConfigured || !google || !GOOGLE_WEB_CLIENT_ID) return;
  google.GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID ?? undefined,
  });
  googleConfigured = true;
}

// A Google ID token stays valid for an hour, so "Create an account" after a
// no_account answer reuses it instead of opening the account picker again.
const TOKEN_REUSE_MS = 5 * 60_000;
let lastNoAccountToken: { idToken: string; at: number } | null = null;

export async function continueWithGoogle(
  intent: NativeAuthIntent,
): Promise<SocialAuthResult> {
  if (!googleSignInAvailable || !google) {
    return failed("google", "Google sign-in isn't available in this build.");
  }
  const { GoogleSignin, isErrorWithCode, statusCodes } = google;
  configureGoogle();

  let idToken: string | null = null;
  if (
    intent === "register" &&
    lastNoAccountToken &&
    Date.now() - lastNoAccountToken.at < TOKEN_REUSE_MS
  ) {
    idToken = lastNoAccountToken.idToken;
  }
  lastNoAccountToken = null;

  if (!idToken) {
    try {
      if (Platform.OS === "android") {
        await GoogleSignin.hasPlayServices({
          showPlayServicesUpdateDialog: true,
        });
      }
      // The SDK remembers the last account and signs straight back into it.
      // Clearing it first shows the picker, so someone can choose a different
      // account to link or to sign in with.
      await GoogleSignin.signOut().catch(() => null);
      const res = await GoogleSignin.signIn();
      if (res.type === "cancelled") return { status: "cancelled" };
      idToken = res.data.idToken;
    } catch (err) {
      if (
        isErrorWithCode(err) &&
        (err.code === statusCodes.SIGN_IN_CANCELLED ||
          err.code === statusCodes.IN_PROGRESS)
      ) {
        return { status: "cancelled" };
      }
      if (
        isErrorWithCode(err) &&
        err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE
      ) {
        return failed(
          "google",
          "Google Play services isn't available on this device.",
        );
      }
      return failed("google");
    }
  }
  if (!idToken) return failed("google");

  const res = await postJson("/api/auth/native/google", { idToken, intent });
  const out = finish("google", intent, res);
  if (out.status === "error" && out.failure.code === "no_account") {
    lastNoAccountToken = { idToken, at: Date.now() };
  }
  return out;
}

/**
 * Clears the Google account the SDK cached, while the app signs out. Call it
 * from the screens that sign out (settings, account deletion).
 */
export function useGoogleSignOutHook() {
  const { addSignOutHook } = useAuth();
  useEffect(() => {
    if (!googleSignInAvailable || !google) return;
    const { GoogleSignin } = google;
    return addSignOutHook(async () => {
      configureGoogle();
      await GoogleSignin.signOut();
    });
  }, [addSignOutHook]);
}

// ── Apple ───────────────────────────────────────────────────────────────────

/** Sign in with Apple runs on iOS only. */
export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

function randomNonce() {
  return Array.from(Crypto.getRandomBytes(32), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function continueWithApple(
  intent: NativeAuthIntent,
): Promise<SocialAuthResult> {
  // Apple signs the SHA-256 of the nonce into the identity token. The server
  // gets the raw value, hashes it and compares, so a token lifted from another
  // sign-in can't be replayed here.
  const nonce = randomNonce();
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    const hashed = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      nonce,
    );
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      err.code === "ERR_REQUEST_CANCELED"
    ) {
      return { status: "cancelled" };
    }
    return failed("apple");
  }

  if (!credential.identityToken) return failed("apple");

  const res = await postJson("/api/auth/native/apple", {
    identityToken: credential.identityToken,
    authorizationCode: credential.authorizationCode,
    nonce,
    intent,
  });
  return finish("apple", intent, res);
}
