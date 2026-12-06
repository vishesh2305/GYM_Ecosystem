/**
 * The page's side of signing in (ADR 021). Tokens live in httpOnly cookies set by the Worker; the page only
 * sees when the access token expires (the __Host-gym_exp cookie).
 *
 * The API revokes the whole session when a refresh token is used twice, so a refresh must never run twice
 * at once: one refresh per tab at a time (a shared promise), and one across tabs (the Web Locks API). Inside
 * the lock, a tab that finds the expiry already moved on knows another tab refreshed and skips its own.
 */

const EXPIRES = "__Host-gym_exp";
/** Refresh ahead of time when the access token has less than this left. */
const MARGIN_MS = 30_000;

export function readExpiry(cookies: string): number | null {
  for (const part of cookies.split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === EXPIRES) {
      const ms = Number(value);
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
  }
  return null;
}

export interface SessionDeps {
  fetch: typeof fetch;
  cookies: () => string;
  locks: { request(name: string, work: () => Promise<boolean>): Promise<boolean> } | undefined;
  now: () => number;
  onSignedOut: () => void;
}

export function createSession(deps: SessionDeps) {
  let inFlight: Promise<boolean> | null = null;
  const expiry = () => readExpiry(deps.cookies());

  /** Get fresh tokens; true when signed in afterwards. */
  function refresh(): Promise<boolean> {
    inFlight ??= run().finally(() => (inFlight = null));
    return inFlight;
  }

  async function run(): Promise<boolean> {
    const seen = expiry();
    const work = async () => {
      const current = expiry();
      if (current !== null && current !== seen && current - deps.now() > MARGIN_MS) return true;
      const res = await deps.fetch("/api/session/refresh", { method: "POST" });
      return res.ok;
    };
    return deps.locks ? deps.locks.request("gym-session-refresh", work) : work();
  }

  /** fetch for /api/v1/…: refreshes ahead of expiry, and once more after a 401 before giving up. */
  async function sessionFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const before = expiry();
    if (before !== null && before - deps.now() < MARGIN_MS) await refresh();
    let res = await deps.fetch(input, init);
    if (res.status === 401 && expiry() !== null) {
      if (await refresh()) res = await deps.fetch(input, init);
      if (res.status === 401) deps.onSignedOut();
    }
    return res;
  }

  return { refresh, fetch: sessionFetch };
}
