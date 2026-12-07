/**
 * The member's sign-in on this phone. The API gives a short-lived access token and a refresh token; both
 * are kept in the phone's secure storage. The API revokes the whole session when a refresh token is used
 * twice, so only one refresh runs at a time (a shared promise).
 */

/** Refresh ahead of time when the access token has less than this left. */
const MARGIN_MS = 30_000;

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };
export type TokenPair = { accessToken: string; refreshToken: string; expiresIn: number };

/** Where the tokens live between app starts (one JSON string, or null when signed out). */
export interface Store {
  get(): Promise<string | null>;
  set(value: string | null): Promise<void>;
}

export interface SessionDeps {
  baseUrl: string;
  fetch: typeof fetch;
  store: Store;
  now: () => number;
  onSignedOut: () => void;
}

export function createSession(deps: SessionDeps) {
  let tokens: Tokens | null = null;
  let inFlight: Promise<void> | null = null;

  async function save(next: Tokens | null) {
    tokens = next;
    await deps.store.set(next && JSON.stringify(next));
  }

  /** Read the saved tokens at app start; true when signed in. */
  async function load(): Promise<boolean> {
    const saved = await deps.store.get();
    tokens = saved ? (JSON.parse(saved) as Tokens) : null;
    return tokens !== null;
  }

  const signIn = (pair: TokenPair) =>
    save({
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresAt: deps.now() + pair.expiresIn * 1000,
    });

  /** New tokens for the refresh token. A refused refresh token signs out; no network keeps the tokens. */
  function refresh(): Promise<void> {
    inFlight ??= (async () => {
      if (!tokens) return;
      let res: Response;
      try {
        res = await deps.fetch(`${deps.baseUrl}/v1/auth/refresh`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ refreshToken: tokens.refreshToken }),
        });
      } catch {
        return;
      }
      if (res.ok) await signIn((await res.json()) as TokenPair);
      else if (res.status === 400 || res.status === 401) {
        await save(null);
        deps.onSignedOut();
      }
    })().finally(() => (inFlight = null));
    return inFlight;
  }

  function send(input: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (tokens) headers.set("authorization", `Bearer ${tokens.accessToken}`);
    return deps.fetch(input, { ...init, headers });
  }

  /** fetch for API calls: refreshes ahead of expiry, and once more after a 401. */
  async function sessionFetch(input: string, init?: RequestInit): Promise<Response> {
    if (tokens && tokens.expiresAt - deps.now() < MARGIN_MS) await refresh();
    const used = tokens?.accessToken;
    const res = await send(input, init);
    if (res.status !== 401 || !tokens) return res;
    // Another call may have refreshed while this one was out; then just try again.
    if (tokens.accessToken === used) await refresh();
    return tokens ? send(input, init) : res;
  }

  async function signOut() {
    await send(`${deps.baseUrl}/v1/auth/logout`, { method: "POST" }).catch(() => undefined);
    await save(null);
  }

  return { load, signIn, signOut, fetch: sessionFetch };
}
