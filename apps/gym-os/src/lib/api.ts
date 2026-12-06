import { ApiError, createClient, routes } from "@gym/contracts";
import { createSession } from "./session";

export { ApiError, routes };

export type SessionView = { signedIn: boolean; mfa: boolean; expiresAt: number | null };

const signedOutListeners = new Set<() => void>();
/** Called when the session ends under the page (expired, or signed out elsewhere). */
export function onSignedOut(listener: () => void) {
  signedOutListeners.add(listener);
  return () => void signedOutListeners.delete(listener);
}

export const session = createSession({
  fetch: (input, init) => fetch(input, init),
  cookies: () => document.cookie,
  locks: typeof navigator !== "undefined" ? navigator.locks : undefined,
  now: () => Date.now(),
  onSignedOut: () => signedOutListeners.forEach((listener) => listener()),
});

/** The typed API client: every call goes through the Worker at /api with the session's cookies. */
export const api = createClient({ baseUrl: "/api", fetch: session.fetch });

/**
 * The client for a write that moves money or lets someone in: the API runs it once per key, so a double
 * click or a retry after a lost answer cannot charge twice (ADR 004). Keep one key per action the person
 * means to do (useActionKey).
 */
export const apiWithKey = (idempotencyKey: string) =>
  createClient({
    baseUrl: "/api",
    fetch: session.fetch,
    headers: () => ({ "idempotency-key": idempotencyKey }),
  });

export async function getSession(): Promise<SessionView> {
  const res = await fetch("/api/session", { cache: "no-store" });
  return (await res.json()) as SessionView;
}

/**
 * Sign-in calls whose answer carries tokens. The Worker keeps the tokens and answers the rest, so these
 * cannot use the typed client (its response check expects the tokens).
 */
export async function signInCall(
  path: "/v1/auth/otp/verify" | "/v1/auth/mfa/verify",
  body: object,
) {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => undefined)) as
    (SessionView & { detail?: string; title?: string }) | undefined;
  if (!res.ok)
    throw new ApiError(res.status, {
      type: "about:blank",
      title: data?.title ?? "Sign-in failed",
      status: res.status,
      ...(data?.detail !== undefined && { detail: data.detail }),
    });
  return data as SessionView;
}

/** A message for people: the API's explanation when there is one. */
export function messageOf(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return "Too many tries. Please wait a minute and try again.";
    // A form the API refused: say which fields, in the API's words ("gstin: Enter a valid 15-character GSTIN").
    const fields = error.problem?.errors?.map((e) =>
      e.path ? `${e.path}: ${e.message}` : e.message,
    );
    if (fields?.length) return fields.join(". ");
    return error.message;
  }
  return "Something went wrong. Please check your connection and try again.";
}
