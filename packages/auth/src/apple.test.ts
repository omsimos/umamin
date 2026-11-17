import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AppleAuthError,
  createClientSecret,
  exchangeAuthorizationCode,
  revokeToken,
} from "./apple";
import { decodeBase64urlIgnorePadding } from "./encoding";

type CryptoKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;
type CryptoKeyPair = { publicKey: CryptoKey; privateKey: CryptoKey };

let publicKey: CryptoKey;
let pem: string;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  publicKey = pair.publicKey;
  const pkcs8 = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  );
  const body = Buffer.from(pkcs8).toString("base64");
  pem = `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g)?.join("\n")}\n-----END PRIVATE KEY-----\n`;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const config = () => ({
  teamId: "TEAM123456",
  keyId: "KEY1234567",
  privateKey: pem,
  clientId: "link.umamin.app",
});

const decode = (segment: string) =>
  JSON.parse(new TextDecoder().decode(decodeBase64urlIgnorePadding(segment)));

async function verifiesWithPublicKey(jwt: string): Promise<boolean> {
  const [head, body, sig] = jwt.split(".") as [string, string, string];
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    decodeBase64urlIgnorePadding(sig) as Uint8Array<ArrayBuffer>,
    new TextEncoder().encode(`${head}.${body}`),
  );
}

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(
    async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentForm(fetchMock: ReturnType<typeof stubFetch>) {
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  return {
    url: String(url),
    form: Object.fromEntries(new URLSearchParams(String(init?.body))),
  };
}

describe("createClientSecret", () => {
  it("signs an ES256 JWT Apple can check with the key's public half", async () => {
    const now = 1_800_000_000_000;
    const jwt = await createClientSecret(config(), { now });
    const [head, body] = jwt.split(".") as [string, string];

    expect(decode(head)).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(decode(body)).toEqual({
      iss: "TEAM123456",
      iat: now / 1000,
      exp: now / 1000 + 300,
      aud: "https://appleid.apple.com",
      sub: "link.umamin.app",
    });
    expect(await verifiesWithPublicKey(jwt)).toBe(true);
  });

  it("reads a PEM stored on one line with escaped newlines", async () => {
    const oneLine = pem.replaceAll("\n", "\\n");
    const jwt = await createClientSecret({ ...config(), privateKey: oneLine });
    expect(await verifiesWithPublicKey(jwt)).toBe(true);
  });

  it("rejects a private key that isn't PEM", async () => {
    await expect(
      createClientSecret({ ...config(), privateKey: "not a key!" }),
    ).rejects.toThrow();
  });
});

describe("exchangeAuthorizationCode", () => {
  it("posts the code with a signed client secret and returns the refresh token", async () => {
    const fetchMock = stubFetch(200, {
      access_token: "at",
      refresh_token: "rt-1",
      id_token: "id.token.here",
      token_type: "Bearer",
      expires_in: 3600,
    });

    const tokens = await exchangeAuthorizationCode(config(), "code-1");
    expect(tokens).toEqual({ refreshToken: "rt-1", idToken: "id.token.here" });

    const { url, form } = sentForm(fetchMock);
    expect(url).toBe("https://appleid.apple.com/auth/token");
    expect(form).toMatchObject({
      client_id: "link.umamin.app",
      code: "code-1",
      grant_type: "authorization_code",
    });
    expect(await verifiesWithPublicKey(form.client_secret ?? "")).toBe(true);
  });

  it("throws AppleAuthError with Apple's error code", async () => {
    stubFetch(400, { error: "invalid_grant" });
    const err = await exchangeAuthorizationCode(config(), "used").catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AppleAuthError);
    expect((err as AppleAuthError).code).toBe("invalid_grant");
    expect((err as AppleAuthError).status).toBe(400);
  });

  it("throws when Apple answers without a refresh token", async () => {
    stubFetch(200, { access_token: "at" });
    await expect(
      exchangeAuthorizationCode(config(), "code-1"),
    ).rejects.toBeInstanceOf(AppleAuthError);
  });
});

describe("revokeToken", () => {
  it("posts the refresh token to Apple's revoke endpoint", async () => {
    const fetchMock = stubFetch(200, "");
    await revokeToken(config(), "rt-1");

    const { url, form } = sentForm(fetchMock);
    expect(url).toBe("https://appleid.apple.com/auth/revoke");
    expect(form).toMatchObject({
      client_id: "link.umamin.app",
      token: "rt-1",
      token_type_hint: "refresh_token",
    });
    expect(await verifiesWithPublicKey(form.client_secret ?? "")).toBe(true);
  });

  it("throws when Apple refuses", async () => {
    stubFetch(400, { error: "invalid_client" });
    await expect(revokeToken(config(), "rt-1")).rejects.toBeInstanceOf(
      AppleAuthError,
    );
  });
});
