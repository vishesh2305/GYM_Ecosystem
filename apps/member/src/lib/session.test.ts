import { describe, expect, it, vi } from "vitest";
import { createSession, type Store } from "./session";

const pair = (n: number, expiresIn = 900) => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  tokenType: "Bearer" as const,
  expiresIn,
});

function setup(saved: string | null = null) {
  let value = saved;
  const store: Store = { get: async () => value, set: async (v) => void (value = v) };
  let now = 1_000_000;
  let issued = 1;
  const calls: { url: string; auth: string | null; body?: string }[] = [];
  const api = { status: 200, refreshStatus: 200 };
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const auth = new Headers(init?.headers).get("authorization");
    calls.push({ url: u, auth, ...(typeof init?.body === "string" && { body: init.body }) });
    if (u.endsWith("/v1/auth/refresh")) {
      await Promise.resolve();
      if (api.refreshStatus !== 200) return new Response(null, { status: api.refreshStatus });
      return Response.json(pair(++issued));
    }
    return new Response(null, { status: auth === `Bearer access-${issued}` ? api.status : 401 });
  });
  const onSignedOut = vi.fn();
  const session = createSession({
    baseUrl: "https://api.test",
    fetch,
    store,
    now: () => now,
    onSignedOut,
  });
  return {
    session,
    calls,
    api,
    onSignedOut,
    stored: () => value,
    tick: (ms: number) => (now += ms),
    signIn: () => session.signIn(pair(1)),
  };
}

describe("member session", () => {
  it("sends the access token and keeps the tokens across app starts", async () => {
    const t = setup();
    expect(await t.session.load()).toBe(false);
    await t.signIn();
    const res = await t.session.fetch("https://api.test/v1/me");
    expect(res.status).toBe(200);
    expect(t.calls[0]?.auth).toBe("Bearer access-1");

    const again = setup(t.stored());
    expect(await again.session.load()).toBe(true);
  });

  it("refreshes once ahead of expiry, even when many calls start together", async () => {
    const t = setup();
    await t.signIn();
    t.tick(900_000 - 10_000);
    const results = await Promise.all(
      [1, 2, 3].map(() => t.session.fetch("https://api.test/v1/me")),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    const refreshes = t.calls.filter((c) => c.url.endsWith("/refresh"));
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0]?.body).toBe(JSON.stringify({ refreshToken: "refresh-1" }));
    expect(JSON.parse(t.stored() ?? "{}").refreshToken).toBe("refresh-2");
  });

  it("refreshes after a 401 and tries the call again", async () => {
    const t = setup();
    // The server no longer accepts this access token: the first call is refused.
    await t.session.signIn(pair(0));
    const res = await t.session.fetch("https://api.test/v1/me");
    expect(res.status).toBe(200);
    expect(t.calls.map((c) => c.url.split("/").at(-1))).toEqual(["me", "refresh", "me"]);
  });

  it("signs out when the refresh token is refused, but not when the phone is offline", async () => {
    const t = setup();
    await t.signIn();
    t.tick(900_000);
    t.api.refreshStatus = 503;
    await t.session.fetch("https://api.test/v1/me");
    expect(t.onSignedOut).not.toHaveBeenCalled();
    expect(t.stored()).not.toBeNull();

    t.api.refreshStatus = 401;
    await t.session.fetch("https://api.test/v1/me");
    expect(t.onSignedOut).toHaveBeenCalledOnce();
    expect(t.stored()).toBeNull();
  });

  it("signing out tells the API and forgets the tokens", async () => {
    const t = setup();
    await t.signIn();
    await t.session.signOut();
    expect(t.calls.at(-1)).toMatchObject({
      url: "https://api.test/v1/auth/logout",
      auth: "Bearer access-1",
    });
    expect(t.stored()).toBeNull();
    expect(await t.session.load()).toBe(false);
  });
});
