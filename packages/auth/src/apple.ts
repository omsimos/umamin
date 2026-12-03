import { encodeBase64urlNoPadding } from "./encoding";

// The lib setting has no DOM types, so name Web Crypto's key type through the
// global that both Node and Workers type.
type CryptoKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

// Sign in with Apple, server side: the client secret Apple expects in place of
// a static one, the authorization code exchange (for the refresh token) and
// token revocation. Apple asks apps that offer account deletion to revoke the
// user's tokens when the account is deleted, which is why the refresh token is
// kept at all.

const TOKEN_ENDPOINT = "https://appleid.apple.com/auth/token";
const REVOKE_ENDPOINT = "https://appleid.apple.com/auth/revoke";
const CLIENT_SECRET_AUDIENCE = "https://appleid.apple.com";
// Apple accepts up to six months. Each request signs a fresh one, so five
// minutes is plenty and limits what a leaked secret is good for.
const CLIENT_SECRET_TTL_SECONDS = 5 * 60;

export type AppleClientConfig = {
  // The 10-character Apple Developer team id.
  teamId: string;
  // The id of the Sign in with Apple key (.p8).
  keyId: string;
  // The .p8 file's contents: a PEM "PRIVATE KEY" (PKCS #8, P-256).
  privateKey: string;
  // For a native app, the bundle id.
  clientId: string;
};

export type AppleTokens = {
  refreshToken: string;
  idToken: string | null;
};

/**
 * Apple's token or revoke endpoint answered with an error. `code` is Apple's
 * OAuth error (`invalid_grant` for a used or expired code) when the body had
 * one.
 */
export class AppleAuthError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null, description?: string) {
    super(
      `Apple request failed (${status}${code ? ` ${code}` : ""})${
        description ? `: ${description}` : ""
      }`,
    );
    this.name = "AppleAuthError";
    this.status = status;
    this.code = code;
  }
}

function pemToPkcs8(pem: string): ArrayBuffer {
  // Secret stores often keep a PEM on one line with literal "\n" escapes.
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  if (body === "" || !/^[A-Za-z0-9+/]+=*$/.test(body)) {
    throw new Error("Apple private key is not a PEM PKCS #8 key");
  }
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// Imported once per isolate for each distinct PEM.
let cachedKey: { pem: string; key: Promise<CryptoKey> } | null = null;

function signingKey(pem: string): Promise<CryptoKey> {
  if (!cachedKey || cachedKey.pem !== pem) {
    const key = crypto.subtle
      .importKey(
        "pkcs8",
        pemToPkcs8(pem),
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"],
      )
      .catch((err: unknown) => {
        // A bad key must not stay pinned in the cache.
        cachedKey = null;
        throw err;
      });
    cachedKey = { pem, key };
  }
  return cachedKey.key;
}

function base64urlJson(value: unknown): string {
  return encodeBase64urlNoPadding(
    new TextEncoder().encode(JSON.stringify(value)),
  );
}

/**
 * The ES256 JWT Apple takes as `client_secret`. Web Crypto's ECDSA signature
 * is already the raw r||s form JWS wants, so no DER conversion is needed.
 */
export async function createClientSecret(
  config: AppleClientConfig,
  options: { now?: number } = {},
): Promise<string> {
  const iat = Math.floor((options.now ?? Date.now()) / 1000);
  const header = base64urlJson({ alg: "ES256", kid: config.keyId });
  const payload = base64urlJson({
    iss: config.teamId,
    iat,
    exp: iat + CLIENT_SECRET_TTL_SECONDS,
    aud: CLIENT_SECRET_AUDIENCE,
    sub: config.clientId,
  });
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    await signingKey(config.privateKey),
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${encodeBase64urlNoPadding(new Uint8Array(signature))}`;
}

async function readError(response: Response): Promise<AppleAuthError> {
  const data: unknown = await response.json().catch(() => null);
  const record =
    typeof data === "object" && data !== null
      ? (data as Record<string, unknown>)
      : null;
  return new AppleAuthError(
    response.status,
    typeof record?.error === "string" ? record.error : null,
    typeof record?.error_description === "string"
      ? record.error_description
      : undefined,
  );
}

/**
 * Trades the `authorizationCode` from the app's Apple sign-in for tokens.
 * Throws AppleAuthError when Apple rejects it or sends no refresh token. A
 * network failure rejects with fetch's own error.
 */
export async function exchangeAuthorizationCode(
  config: AppleClientConfig,
  code: string,
): Promise<AppleTokens> {
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: await createClientSecret(config),
      code,
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) throw await readError(response);

  const data: unknown = await response.json().catch(() => null);
  const record =
    typeof data === "object" && data !== null
      ? (data as Record<string, unknown>)
      : null;
  if (typeof record?.refresh_token !== "string") {
    throw new AppleAuthError(response.status, null, "missing refresh_token");
  }
  return {
    refreshToken: record.refresh_token,
    idToken: typeof record.id_token === "string" ? record.id_token : null,
  };
}

/**
 * Revokes a refresh token, which ends the user's Sign in with Apple
 * authorization for this app. Apple answers 200 even for a token it already
 * forgot, so a repeat is harmless. Throws AppleAuthError on any other answer.
 */
export async function revokeToken(
  config: AppleClientConfig,
  refreshToken: string,
): Promise<void> {
  const response = await fetch(REVOKE_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: await createClientSecret(config),
      token: refreshToken,
      token_type_hint: "refresh_token",
    }),
  });
  if (!response.ok) throw await readError(response);
}
