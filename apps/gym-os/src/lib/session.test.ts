import { describe, expect, it, vi } from "vitest";
import { createSession, readExpiry } from "./session";

/** A browser with one expiry cookie and an API that answers `status` (401 means "token expired"). */
function fakeBrowser({ expiresIn = 600_000, refreshOk = true } = {}) {
  const now = 1_000_000;
  let expiry: number | null = now + expiresIn;
  const calls: string[] = [];
  let apiStatus = 200;
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url === "/api/session/refresh") {
      await new Promise((r) => setTimeout(r, 5));
      if (!refreshOk) {
        expiry = null;
        return new Response(null, { status: 401 });
      }
      expiry = now + 900_000;
      apiStatus = 200;
      return new Response("{}", { status: 200 });
    }
    return new Response("{}", { status: apiStatus });
  });
  const lockHolders: string[] = [];
  const locks = {
    request: vi.fn(async (name: string, work: () => Promise<boolean>) => {
      lockHolders.push(name);
      return work();
    }),
  };
  const signedOut = vi.fn();
  const session = createSession({
    fetch: fetch as unknown as typeof globalThis.fetch,
    cookies: () => (expiry === null ? "other=1" : `other=1; __Host-gym_exp=${expiry}`),
    locks,
    now: () => now,
    onSignedOut: signedOut,
  });
  return {
    session,
    calls,
    locks,
    lockHolders,
    signedOut,
    expireToken: () => (apiStatus = 401),
    setExpiry: (ms: number | null) => (expiry = ms),
    refreshCount: () => calls.filter((c) => c === "/api/session/refresh").length,
  };
}

describe("reading the expiry cookie", () => {
  it("finds the time among other cookies, and nothing when it is missing or broken", () => {
    expect(readExpiry("a=1; __Host-gym_exp=1700000000000; b=2")).toBe(1_700_000_000_000);
    expect(readExpiry("a=1")).toBeNull();
    expect(readExpiry("__Host-gym_exp=soon")).toBeNull();
  });
});

describe("refreshing the session", () => {
  it("refreshes once for any number of requests that need it at the same moment", async () => {
    const b = fakeBrowser();
    b.expireToken();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => b.session.fetch("/api/v1/orgs")),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(b.refreshCount()).toBe(1);
    expect(b.lockHolders).toEqual(["gym-session-refresh"]);
  });

  it("skips the refresh when another tab already did it while this one waited for the lock", async () => {
    const b = fakeBrowser();
    b.locks.request.mockImplementationOnce(async (_name, work) => {
      b.setExpiry(1_000_000 + 900_000); // the other tab's refresh moved the expiry on
      return work();
    });
    expect(await b.session.refresh()).toBe(true);
    expect(b.refreshCount()).toBe(0);
  });

  it("refreshes before a request when the token is about to expire", async () => {
    const b = fakeBrowser({ expiresIn: 10_000 });
    await b.session.fetch("/api/v1/orgs");
    expect(b.calls).toEqual(["/api/session/refresh", "/api/v1/orgs"]);
  });

  it("retries a refused request once after refreshing", async () => {
    const b = fakeBrowser();
    b.expireToken();
    const res = await b.session.fetch("/api/v1/orgs", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(b.calls).toEqual(["/api/v1/orgs", "/api/session/refresh", "/api/v1/orgs"]);
    expect(b.signedOut).not.toHaveBeenCalled();
  });

  it("signs out when the refresh is refused", async () => {
    const b = fakeBrowser({ refreshOk: false });
    b.expireToken();
    const res = await b.session.fetch("/api/v1/orgs");
    expect(res.status).toBe(401);
    expect(b.signedOut).toHaveBeenCalledOnce();
  });

  it("leaves a 401 alone when nobody is signed in", async () => {
    const b = fakeBrowser();
    b.setExpiry(null);
    b.expireToken();
    const res = await b.session.fetch("/api/v1/me");
    expect(res.status).toBe(401);
    expect(b.refreshCount()).toBe(0);
    expect(b.signedOut).not.toHaveBeenCalled();
  });

  it("works without the Web Locks API (older browsers), still once per tab", async () => {
    const b = fakeBrowser();
    const session = createSession({
      fetch: vi.fn(async () => new Response("{}")) as unknown as typeof globalThis.fetch,
      cookies: () => "__Host-gym_exp=1",
      locks: undefined,
      now: () => 1_000_000,
      onSignedOut: b.signedOut,
    });
    const [a, c] = await Promise.all([session.refresh(), session.refresh()]);
    expect(a && c).toBe(true);
  });
});
