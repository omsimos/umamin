import { decodeBase64urlIgnorePadding } from "./encoding";

// The lib setting has no DOM types, so name Web Crypto's key type through the
// global that both Node and Workers type.
type CryptoKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

// Verifies an OpenID Connect ID token that a client handed us, such as the one
// the native app gets from Google or Apple sign-in. Unlike decodeIdTokenClaims
// in ./google, this checks the signature against the provider's published keys,
// so the token may come from anywhere.

export type IdTokenErrorCode =
  | "malformed"
  | "unsupported_alg"
  | "unknown_kid"
  | "jwks_unavailable"
  | "bad_signature"
  | "wrong_issuer"
  | "wrong_audience"
  | "expired"
  | "issued_in_future"
  | "nonce_mismatch";

export class IdTokenError extends Error {
  readonly code: IdTokenErrorCode;

  constructor(code: IdTokenErrorCode, detail?: string) {
    super(`ID token rejected (${code})${detail ? `: ${detail}` : ""}`);
    this.name = "IdTokenError";
    this.code = code;
  }
}

export type IdTokenClaims = Record<string, unknown> & {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat: number;
};

export type VerifyIdTokenOptions = {
  jwksUrl: string;
  issuers: readonly string[];
  audiences: readonly string[];
  // When set, the token's `nonce` claim must equal it exactly.
  nonce?: string;
  // Milliseconds since the epoch. Defaults to Date.now().
  now?: number;
};

// Allowed clock difference between us and the issuer, in seconds.
const CLOCK_SKEW_SECONDS = 60;
// Google and Apple rotate keys with days of overlap, so an hour-old key set is
// fine. An unknown kid refetches sooner (see below).
const JWKS_TTL_MS = 60 * 60 * 1000;
// An unknown kid triggers at most one refetch per this window, so a stream of
// tokens with made-up kids can't turn into a stream of JWKS requests.
const JWKS_REFETCH_COOLDOWN_MS = 30 * 1000;

type Jwk = { kid?: unknown; kty?: unknown; n?: unknown; e?: unknown };

type JwksEntry = {
  keys: Map<string, Promise<CryptoKey>>;
  fetchedAt: number;
};

// Per isolate, keyed by JWKS URL.
const jwksCache = new Map<string, JwksEntry>();
const jwksInflight = new Map<string, Promise<JwksEntry>>();

/** Test-only: forget every cached key set. */
export function __clearJwksCache(): void {
  jwksCache.clear();
  jwksInflight.clear();
}

function importRsaKey(jwk: Jwk): Promise<CryptoKey> {
  // Only the RSA parameters: some providers add fields (`alg`, `use`) that a
  // strict importKey would cross-check against the algorithm.
  return crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n as string, e: jwk.e as string },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
}

async function fetchJwks(url: string, now: number): Promise<JwksEntry> {
  let body: unknown;
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw new IdTokenError("jwks_unavailable", `HTTP ${response.status}`);
    }
    body = await response.json();
  } catch (err) {
    if (err instanceof IdTokenError) throw err;
    throw new IdTokenError(
      "jwks_unavailable",
      err instanceof Error ? err.message : String(err),
    );
  }

  const list =
    typeof body === "object" && body !== null && "keys" in body
      ? (body as { keys: unknown }).keys
      : null;
  if (!Array.isArray(list)) {
    throw new IdTokenError("jwks_unavailable", "no keys array");
  }

  const keys = new Map<string, Promise<CryptoKey>>();
  for (const jwk of list as Jwk[]) {
    if (
      typeof jwk?.kid !== "string" ||
      jwk.kty !== "RSA" ||
      typeof jwk.n !== "string" ||
      typeof jwk.e !== "string"
    ) {
      continue;
    }
    const imported = importRsaKey(jwk);
    // A key that fails to import is treated as absent when it is looked up;
    // this keeps the rejection from going unhandled meanwhile.
    imported.catch(() => undefined);
    keys.set(jwk.kid, imported);
  }
  return { keys, fetchedAt: now };
}

// One fetch per URL at a time, so a burst of sign-ins on a cold isolate shares
// a single request.
function loadJwks(url: string, now: number): Promise<JwksEntry> {
  const pending = jwksInflight.get(url);
  if (pending) return pending;
  const load = fetchJwks(url, now)
    .then((entry) => {
      jwksCache.set(url, entry);
      return entry;
    })
    .finally(() => {
      if (jwksInflight.get(url) === load) jwksInflight.delete(url);
    });
  jwksInflight.set(url, load);
  return load;
}

async function keyFor(url: string, kid: string, now: number) {
  let entry = jwksCache.get(url);
  if (!entry) {
    entry = await loadJwks(url, now);
  } else if (now - entry.fetchedAt >= JWKS_TTL_MS) {
    // Providers publish a key for days before using it and keep it for days
    // after, so a stale set still verifies. A failed refresh falls back to it
    // instead of failing every sign-in while the JWKS endpoint is down.
    const stale = entry;
    entry = await loadJwks(url, now).catch(() => stale);
  }
  let key = entry.keys.get(kid);
  // The provider may have rotated in a key after we cached the set.
  if (!key && now - entry.fetchedAt >= JWKS_REFETCH_COOLDOWN_MS) {
    entry = await loadJwks(url, now);
    key = entry.keys.get(kid);
  }
  if (!key) throw new IdTokenError("unknown_kid", kid);
  try {
    return await key;
  } catch {
    throw new IdTokenError("unknown_kid", kid);
  }
}

function decodeSegment(segment: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      new TextDecoder().decode(decodeBase64urlIgnorePadding(segment)),
    );
  } catch {
    throw new IdTokenError("malformed");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new IdTokenError("malformed");
  }
  return parsed as Record<string, unknown>;
}

/**
 * Checks the token's RS256 signature against the provider's JWKS, then `iss`,
 * `aud`, `exp`, `iat` and (when given) `nonce`. Returns the claims, or throws
 * IdTokenError with a code saying which check failed.
 */
export async function verifyIdToken(
  token: string,
  options: VerifyIdTokenOptions,
): Promise<IdTokenClaims> {
  const now = options.now ?? Date.now();
  const parts = token.split(".");
  if (parts.length !== 3) throw new IdTokenError("malformed");
  const [headerB64, payloadB64, signatureB64] = parts as [
    string,
    string,
    string,
  ];

  const header = decodeSegment(headerB64);
  // Pinning the algorithm is what stops "alg": "none" and HS256-with-the-
  // public-key forgeries.
  if (header.alg !== "RS256") {
    throw new IdTokenError("unsupported_alg", String(header.alg));
  }
  if (typeof header.kid !== "string" || header.kid === "") {
    throw new IdTokenError("malformed", "missing kid");
  }
  const claims = decodeSegment(payloadB64);

  let signature: Uint8Array;
  try {
    signature = decodeBase64urlIgnorePadding(signatureB64);
  } catch {
    throw new IdTokenError("malformed");
  }

  const key = await keyFor(options.jwksUrl, header.kid, now);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    signature as Uint8Array<ArrayBuffer>,
    new TextEncoder().encode(`${headerB64}.${payloadB64}`),
  );
  if (!valid) throw new IdTokenError("bad_signature");

  if (typeof claims.iss !== "string" || !options.issuers.includes(claims.iss)) {
    throw new IdTokenError("wrong_issuer", String(claims.iss));
  }

  const aud = claims.aud;
  const audList =
    typeof aud === "string"
      ? [aud]
      : Array.isArray(aud) && aud.every((a) => typeof a === "string")
        ? (aud as string[])
        : null;
  if (!audList || !audList.some((a) => options.audiences.includes(a))) {
    throw new IdTokenError("wrong_audience");
  }

  if (typeof claims.sub !== "string" || claims.sub === "") {
    throw new IdTokenError("malformed", "missing sub");
  }

  const nowSeconds = now / 1000;
  if (typeof claims.exp !== "number") {
    throw new IdTokenError("malformed", "missing exp");
  }
  if (nowSeconds > claims.exp + CLOCK_SKEW_SECONDS) {
    throw new IdTokenError("expired");
  }
  if (typeof claims.iat !== "number") {
    throw new IdTokenError("malformed", "missing iat");
  }
  if (claims.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new IdTokenError("issued_in_future");
  }

  if (options.nonce !== undefined && claims.nonce !== options.nonce) {
    throw new IdTokenError("nonce_mismatch");
  }

  return claims as IdTokenClaims;
}
