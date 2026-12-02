import { API_URL } from "./config";
import { friendlyError } from "./errors";

export const GENERIC_ERROR = "Something went wrong. Try again.";
export const CONNECTION_ERROR =
  "Couldn't reach Umamin. Check your connection and try again.";

// Every action answers `Out` or `{ error }` and never throws, the same
// envelope apps/web's callAction returns. Transport failures are folded into
// `{ error }` too, so a screen only ever branches on one shape.
// `code` is set when the server sent a machine-readable reason beside the
// message (the native auth routes do), so a screen can branch without
// matching on wording.
export type ActionResult<Out> = Out | { error: string; code?: string };

type TokenSource = () => string | null;
type UnauthorizedHandler = () => void;

let readToken: TokenSource = () => null;
let onUnauthorized: UnauthorizedHandler = () => {};

// The auth provider owns the token. It registers here once so this module
// stays free of React and can be unit tested.
export function configureApi(options: {
  token: TokenSource;
  onUnauthorized: UnauthorizedHandler;
}) {
  readToken = options.token;
  onUnauthorized = options.onUnauthorized;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function isActionError(res: unknown): res is { error: string } {
  return (
    !!res &&
    typeof res === "object" &&
    "error" in res &&
    typeof (res as { error: unknown }).error === "string"
  );
}

export function actionError(res: unknown): string | undefined {
  return isActionError(res) ? res.error || undefined : undefined;
}

function headers(json: boolean, token: string | null): Record<string, string> {
  const h: Record<string, string> = { accept: "application/json" };
  if (json) h["content-type"] = "application/json";
  if (token) h.authorization = `Bearer ${token}`;
  return h;
}

// A 401 ends the session only if the request carried the token that's still
// current. A request sent with an older token can answer after a password
// change or a sign-in to another account swapped it, and that stale 401 must
// not sign out (and delete) the new session.
function rejectsCurrentSession(status: number, sent: string | null) {
  return status === 401 && sent !== null && sent === readToken();
}

async function readJson(res: Response): Promise<unknown> {
  // The Worker's last-resort handler answers in plain text.
  if (!res.headers.get("content-type")?.includes("application/json")) {
    return null;
  }
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function apiUrl(path: string) {
  return `${API_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** POST /api/actions/<name>. Never throws. */
export async function callAction<Out>(
  name: string,
  input?: unknown,
): Promise<ActionResult<Out>> {
  return postJson<Out>(`/api/actions/${name}`, input);
}

/** POST to any JSON endpoint with the `Out | { error }` envelope. Never throws. */
export async function postJson<Out>(
  path: string,
  input?: unknown,
): Promise<ActionResult<Out>> {
  const token = readToken();
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method: "POST",
      headers: headers(true, token),
      body: JSON.stringify(input ?? {}),
    });
  } catch {
    return { error: CONNECTION_ERROR };
  }

  const body = await readJson(res);
  const code = isActionError(body)
    ? (body as { code?: unknown }).code
    : undefined;

  // A rejected bearer token means the session was revoked (sign-out
  // elsewhere, password change, ban). Sign out locally instead of leaving
  // every screen to show its own error. The native auth routes also answer
  // 401 for a bad password or provider token, with a code that says so; a
  // failed "connect Google" must not sign the user out.
  const sessionRejected = code === undefined || code === "unauthorized";
  if (rejectsCurrentSession(res.status, token) && sessionRejected) {
    if (__DEV__) console.warn(`Signed out by a 401 from POST ${path}`);
    onUnauthorized();
  }

  if (body === null) return { error: GENERIC_ERROR };
  if (isActionError(body)) {
    return typeof code === "string"
      ? { error: friendlyError(body.error), code }
      : { error: friendlyError(body.error) };
  }
  return body as Out;
}

/**
 * GET a read route. Throws ApiError so TanStack Query treats a failure as an
 * error state and can retry it.
 */
export async function getJson<T>(
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const token = readToken();
  let res: Response;
  try {
    res = await fetch(apiUrl(path), { headers: headers(false, token), signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new ApiError(CONNECTION_ERROR, 0);
  }

  if (rejectsCurrentSession(res.status, token)) {
    if (__DEV__) console.warn(`Signed out by a 401 from GET ${path}`);
    onUnauthorized();
  }

  const body = await readJson(res);
  if (!res.ok) {
    const message = isActionError(body)
      ? friendlyError(body.error)
      : GENERIC_ERROR;
    throw new ApiError(message, res.status);
  }
  if (body === null) throw new ApiError(GENERIC_ERROR, res.status);
  return body as T;
}

/** Appends `cursor` (and any extra params) to a read path. */
export function withQuery(
  path: string,
  params: Record<string, string | number | null | undefined>,
) {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(
      ([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`,
    )
    .join("&");
  return qs ? `${path}${path.includes("?") ? "&" : "?"}${qs}` : path;
}
