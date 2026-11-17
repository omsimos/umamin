import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeBase64urlNoPadding } from "./encoding";
import {
  __clearJwksCache,
  IdTokenError,
  type IdTokenErrorCode,
  verifyIdToken,
} from "./jwt";

type CryptoKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;
type CryptoKeyPair = { publicKey: CryptoKey; privateKey: CryptoKey };

const JWKS_URL = "https://issuer.test/keys";
const ISSUER = "https://issuer.test";
const AUDIENCE = "app.client.id";
const NOW = 1_800_000_000_000;
const NOW_S = NOW / 1000;

type KeyPair = {
  kid: string;
  pair: CryptoKeyPair;
  jwk: Record<string, unknown>;
};

async function makeKey(kid: string): Promise<KeyPair> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as Record<
    string,
    unknown
  >;
  return { kid, pair, jwk };
}

const b64 = (value: unknown) =>
  encodeBase64urlNoPadding(new TextEncoder().encode(JSON.stringify(value)));

async function sign(
  key: KeyPair,
  claims: Record<string, unknown>,
  header: Record<string, unknown> = {},
): Promise<string> {
  const head = b64({ alg: "RS256", kid: key.kid, typ: "JWT", ...header });
  const body = b64(claims);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key.pair.privateKey,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${encodeBase64urlNoPadding(new Uint8Array(signature))}`;
}

function claims(over: Record<string, unknown> = {}) {
  return {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "user-sub-1",
    iat: NOW_S - 10,
    exp: NOW_S + 600,
    ...over,
  };
}

// Each call to the stub serves the next key set in `sets` (the last one
// repeats), so a test can model a provider rotating in a new key.
function stubJwks(...sets: KeyPair[][]) {
  let call = 0;
  const fetchMock = vi.fn(async (_input: string | URL | Request) => {
    const set = sets[Math.min(call, sets.length - 1)] ?? [];
    call += 1;
    return Response.json({
      keys: set.map((k) => ({
        ...k.jwk,
        kid: k.kid,
        alg: "RS256",
        use: "sig",
      })),
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const options = (over: Partial<Parameters<typeof verifyIdToken>[1]> = {}) => ({
  jwksUrl: JWKS_URL,
  issuers: [ISSUER],
  audiences: [AUDIENCE],
  now: NOW,
  ...over,
});

async function rejection(promise: Promise<unknown>): Promise<IdTokenErrorCode> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(IdTokenError);
    return (err as IdTokenError).code;
  }
  throw new Error("expected the token to be rejected");
}

let k1: KeyPair;
let k2: KeyPair;

beforeEach(async () => {
  __clearJwksCache();
  k1 ??= await makeKey("k1");
  k2 ??= await makeKey("k2");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("verifyIdToken", () => {
  it("returns the claims of a valid token", async () => {
    const fetchMock = stubJwks([k1]);
    const token = await sign(k1, claims({ email: "a@example.com" }));

    const result = await verifyIdToken(token, options());
    expect(result.sub).toBe("user-sub-1");
    expect(result.email).toBe("a@example.com");
    expect(fetchMock).toHaveBeenCalledWith(JWKS_URL, expect.anything());
  });

  it("caches the key set across verifications", async () => {
    const fetchMock = stubJwks([k1]);
    await verifyIdToken(await sign(k1, claims()), options());
    await verifyIdToken(await sign(k1, claims()), options());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a token signed by a different key under a known kid", async () => {
    stubJwks([k1]);
    // k2's signature, labelled as k1.
    const forged = await sign({ ...k2, kid: "k1" }, claims());
    expect(await rejection(verifyIdToken(forged, options()))).toBe(
      "bad_signature",
    );
  });

  it("rejects a token whose payload was edited after signing", async () => {
    stubJwks([k1]);
    const token = await sign(k1, claims());
    const [head, , sig] = token.split(".");
    const tampered = `${head}.${b64(claims({ sub: "someone-else" }))}.${sig}`;
    expect(await rejection(verifyIdToken(tampered, options()))).toBe(
      "bad_signature",
    );
  });

  it("rejects a token for another audience", async () => {
    stubJwks([k1]);
    const token = await sign(k1, claims({ aud: "other.client.id" }));
    expect(await rejection(verifyIdToken(token, options()))).toBe(
      "wrong_audience",
    );
  });

  it("accepts an audience array that includes ours", async () => {
    stubJwks([k1]);
    const token = await sign(k1, claims({ aud: ["other", AUDIENCE] }));
    await expect(verifyIdToken(token, options())).resolves.toBeTruthy();
  });

  it("rejects a token from another issuer", async () => {
    stubJwks([k1]);
    const token = await sign(k1, claims({ iss: "https://evil.test" }));
    expect(await rejection(verifyIdToken(token, options()))).toBe(
      "wrong_issuer",
    );
  });

  it("rejects an expired token, allowing a minute of clock skew", async () => {
    stubJwks([k1]);
    const justExpired = await sign(k1, claims({ exp: NOW_S - 30 }));
    await expect(verifyIdToken(justExpired, options())).resolves.toBeTruthy();

    const expired = await sign(k1, claims({ exp: NOW_S - 120 }));
    expect(await rejection(verifyIdToken(expired, options()))).toBe("expired");
  });

  it("rejects a token issued in the future", async () => {
    stubJwks([k1]);
    const token = await sign(k1, claims({ iat: NOW_S + 600 }));
    expect(await rejection(verifyIdToken(token, options()))).toBe(
      "issued_in_future",
    );
  });

  it("checks the nonce only when one is given", async () => {
    stubJwks([k1]);
    const token = await sign(k1, claims({ nonce: "abc" }));
    await expect(verifyIdToken(token, options())).resolves.toBeTruthy();
    await expect(
      verifyIdToken(token, options({ nonce: "abc" })),
    ).resolves.toBeTruthy();
    expect(
      await rejection(verifyIdToken(token, options({ nonce: "xyz" }))),
    ).toBe("nonce_mismatch");

    const noNonce = await sign(k1, claims());
    expect(
      await rejection(verifyIdToken(noNonce, options({ nonce: "abc" }))),
    ).toBe("nonce_mismatch");
  });

  it("refuses any algorithm but RS256", async () => {
    stubJwks([k1]);
    const token = await sign(k1, claims(), { alg: "none" });
    expect(await rejection(verifyIdToken(token, options()))).toBe(
      "unsupported_alg",
    );
  });

  it("refetches the key set once when a token names an unknown kid", async () => {
    // The provider rotated in k2 after we cached a set holding only k1.
    const fetchMock = stubJwks([k1], [k1, k2]);
    await verifyIdToken(await sign(k1, claims()), options());

    const later = NOW + 60_000;
    const token = await sign(
      k2,
      claims({ iat: later / 1000, exp: later / 1000 + 600 }),
    );
    const result = await verifyIdToken(token, options({ now: later }));
    expect(result.sub).toBe("user-sub-1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not refetch for every unknown kid", async () => {
    const fetchMock = stubJwks([k1]);
    await verifyIdToken(await sign(k1, claims()), options());

    const later = NOW + 60_000;
    const fresh = claims({ iat: later / 1000, exp: later / 1000 + 600 });
    const madeUp = (kid: string) => sign({ ...k2, kid }, fresh);

    expect(
      await rejection(
        verifyIdToken(await madeUp("x1"), options({ now: later })),
      ),
    ).toBe("unknown_kid");
    expect(
      await rejection(
        verifyIdToken(await madeUp("x2"), options({ now: later + 1000 })),
      ),
    ).toBe("unknown_kid");
    // The first fetch, then one refetch; the second miss was inside the
    // cooldown.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports an unreachable key set as jwks_unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 503 })),
    );
    const token = await sign(k1, claims());
    expect(await rejection(verifyIdToken(token, options()))).toBe(
      "jwks_unavailable",
    );
  });

  it("keeps verifying with a stale key set while the endpoint is down", async () => {
    stubJwks([k1]);
    await verifyIdToken(await sign(k1, claims()), options());

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 503 })),
    );
    // Past the cache's lifetime, so a refresh is attempted and fails.
    const later = NOW + 2 * 60 * 60_000;
    const token = await sign(
      k1,
      claims({ iat: later / 1000, exp: later / 1000 + 600 }),
    );
    const result = await verifyIdToken(token, options({ now: later }));
    expect(result.sub).toBe("user-sub-1");
  });

  it("rejects a token that isn't three segments", async () => {
    stubJwks([k1]);
    expect(await rejection(verifyIdToken("a.b", options()))).toBe("malformed");
  });
});
