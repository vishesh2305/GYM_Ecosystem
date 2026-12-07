import { describe, expect, it, vi } from "vitest";
import { handle } from "./proxy";

const API = "https://api.example.com";
const APP = "https://gym-os.example.com";
const env = { API_URL: API };

/** An unsigned JWT with these claims: the proxy only reads it, the API verifies it. */
const jwt = (claims: object) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
const mfaToken = jwt({ sub: "u", amr: ["otp", "mfa"], exp: inOneHour() });

type Call = { url: string; init: RequestInit };

/** A fake API: answers with `reply`, records what it was sent. */
function fakeApi(reply: (url: string) => Response = () => Response.json({ ok: true })) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return reply(url);
  });
  return { calls, fetch: fetch as unknown as typeof globalThis.fetch };
}

function browser(
  path: string,
  {
    method = "GET",
    cookies = {},
    origin,
    body,
    headers = {},
  }: {
    method?: string;
    cookies?: Record<string, string>;
    origin?: string;
    body?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const cookie = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  return new Request(`${APP}${path}`, {
    method,
    headers: { ...(cookie && { cookie }), ...(origin && { origin }), ...headers },
    ...(body !== undefined && { body }),
  });
}

const signedIn = { "__Host-gym_at": mfaToken, "__Host-gym_rt": "refresh-1" };
const headerOf = (call: Call | undefined, name: string) =>
  new Headers(call?.init.headers).get(name);
const setCookies = (res: Response) => res.headers.getSetCookie();

describe("forwarding to the API", () => {
  it("sends the access token from the cookie, the query, and nothing else of the browser's", async () => {
    const api = fakeApi(() =>
      Response.json([{ id: 1 }], { headers: { "set-cookie": "evil=1", "x-internal": "1" } }),
    );
    const res = await handle(
      browser("/api/v1/orgs?stage=new", {
        cookies: { ...signedIn, other: "x" },
        headers: { "accept-language": "hi", "x-custom": "no" },
      }),
      env,
      api.fetch,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 1 }]);
    expect(api.calls[0]?.url).toBe(`${API}/v1/orgs?stage=new`);
    expect(headerOf(api.calls[0], "authorization")).toBe(`Bearer ${mfaToken}`);
    expect(headerOf(api.calls[0], "accept-language")).toBe("hi");
    expect(headerOf(api.calls[0], "cookie")).toBeNull();
    expect(headerOf(api.calls[0], "x-custom")).toBeNull();
    expect(setCookies(res)).toEqual([]);
    expect(res.headers.get("x-internal")).toBeNull();
  });

  it("sends no token when signed out, and passes the API's answer through", async () => {
    const api = fakeApi(() => Response.json({ status: 401 }, { status: 401 }));
    const res = await handle(browser("/api/v1/me"), env, api.fetch);
    expect(res.status).toBe(401);
    expect(headerOf(api.calls[0], "authorization")).toBeNull();
  });

  it("forwards a write with its body and idempotency key, and no address headers", async () => {
    const api = fakeApi(() => Response.json({ id: "p" }, { status: 201 }));
    const res = await handle(
      browser("/api/v1/orgs/o/invoices/i/payments", {
        method: "POST",
        cookies: signedIn,
        origin: APP,
        body: '{"amountPaise":100}',
        headers: {
          "content-type": "application/json",
          "idempotency-key": "key-1",
          "cf-connecting-ip": "203.0.113.9",
        },
      }),
      env,
      api.fetch,
    );
    expect(res.status).toBe(201);
    expect(api.calls[0]?.init.method).toBe("POST");
    expect(new TextDecoder().decode(api.calls[0]?.init.body as ArrayBuffer)).toBe(
      '{"amountPaise":100}',
    );
    expect(headerOf(api.calls[0], "idempotency-key")).toBe("key-1");
    expect(headerOf(api.calls[0], "content-type")).toBe("application/json");
    // The API takes the address from its own proxy (TRUST_PROXY); one the Worker sent would be ignored.
    expect(headerOf(api.calls[0], "x-forwarded-for")).toBeNull();
  });

  it("keeps a PDF's type and file name", async () => {
    const api = fakeApi(
      () =>
        new Response("%PDF-1.7", {
          headers: {
            "content-type": "application/pdf",
            "content-disposition": 'inline; filename="INV-1.pdf"',
          },
        }),
    );
    const res = await handle(
      browser("/api/v1/orgs/o/invoices/i/pdf", { cookies: signedIn }),
      env,
      api.fetch,
    );
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="INV-1.pdf"');
    expect(await res.text()).toBe("%PDF-1.7");
  });

  it("answers 502 when the API cannot be reached", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("network");
    }) as unknown as typeof globalThis.fetch;
    const res = await handle(browser("/api/v1/orgs"), env, fetch);
    expect(res.status).toBe(502);
    expect(((await res.json()) as { detail: string }).detail).toMatch(/could not be reached/);
  });

  it("only knows /api/v1 and its own session routes", async () => {
    const api = fakeApi();
    for (const path of ["/api/v2/orgs", "/api/", "/api/session/other", "/api/v1/auth/refresh"])
      expect((await handle(browser(path), env, api.fetch)).status).toBe(404);
    expect(api.calls).toEqual([]);
  });
});

describe("cross-site requests", () => {
  it("refuses a write from another site, or with no origin, before it reaches the API", async () => {
    const api = fakeApi();
    for (const origin of ["https://evil.example", undefined]) {
      const res = await handle(
        browser("/api/v1/orgs", {
          method: "POST",
          cookies: signedIn,
          body: "{}",
          ...(origin && { origin }),
        }),
        env,
        api.fetch,
      );
      expect(res.status).toBe(403);
    }
    expect(api.calls).toEqual([]);
  });

  it("allows reads without an origin header", async () => {
    const api = fakeApi();
    expect((await handle(browser("/api/v1/orgs"), env, api.fetch)).status).toBe(200);
  });
});

describe("signing in keeps the tokens out of the page", () => {
  const tokens = (accessToken: string) => ({
    accessToken,
    refreshToken: "refresh-2",
    tokenType: "Bearer",
    expiresIn: 900,
    isNewUser: true,
  });

  it.each(["/v1/auth/otp/verify", "/v1/auth/mfa/verify", "/v1/auth/social/google"])(
    "%s stores the tokens in cookies the page cannot read and returns the rest",
    async (path) => {
      const api = fakeApi(() => Response.json(tokens(mfaToken)));
      const res = await handle(
        browser(`/api${path}`, { method: "POST", origin: APP, body: "{}" }),
        env,
        api.fetch,
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body).toMatchObject({ isNewUser: true, signedIn: true, mfa: true });
      expect(body.accessToken).toBeUndefined();
      expect(body.refreshToken).toBeUndefined();
      expect(setCookies(res)).toEqual([
        expect.stringMatching(
          /^__Host-gym_at=x\.[\w-]+\.sig; Path=\/; Secure; SameSite=Strict; HttpOnly; Max-Age=900$/,
        ),
        expect.stringMatching(
          /^__Host-gym_rt=refresh-2; Path=\/; Secure; SameSite=Strict; HttpOnly; Max-Age=2592000$/,
        ),
        expect.stringMatching(
          /^__Host-gym_exp=\d+; Path=\/; Secure; SameSite=Strict; Max-Age=2592000$/,
        ),
      ]);
    },
  );

  it("sets no cookies when the code is wrong", async () => {
    const api = fakeApi(() => Response.json({ detail: "That code is not right" }, { status: 400 }));
    const res = await handle(
      browser("/api/v1/auth/otp/verify", { method: "POST", origin: APP, body: "{}" }),
      env,
      api.fetch,
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { detail: string }).detail).toBe("That code is not right");
    expect(setCookies(res)).toEqual([]);
  });

  it("clears the cookies on sign-out, even when the API says the session already ended", async () => {
    const api = fakeApi(() => Response.json({ status: 401 }, { status: 401 }));
    for (const path of ["/api/v1/auth/logout", "/api/v1/auth/logout-all"]) {
      const res = await handle(
        browser(path, { method: "POST", origin: APP, cookies: signedIn }),
        env,
        api.fetch,
      );
      expect(setCookies(res)).toEqual([
        expect.stringMatching(/^__Host-gym_at=; .*Max-Age=0$/),
        expect.stringMatching(/^__Host-gym_rt=; .*Max-Age=0$/),
        expect.stringMatching(/^__Host-gym_exp=; .*Max-Age=0$/),
      ]);
    }
  });
});

describe("the page's view of the session", () => {
  const session = async (cookies: Record<string, string> = {}) =>
    (await handle(browser("/api/session", { cookies }), env, fakeApi().fetch)).json();

  it("says whether someone is signed in and has passed two-step verification", async () => {
    const exp = inOneHour();
    expect(await session({ "__Host-gym_at": jwt({ sub: "u", amr: ["otp"], exp }) })).toEqual({
      signedIn: true,
      mfa: false,
      expiresAt: exp * 1000,
    });
    expect(await session(signedIn)).toMatchObject({ signedIn: true, mfa: true });
    expect(await session()).toEqual({ signedIn: false, mfa: false, expiresAt: null });
    expect(await session({ "__Host-gym_at": "garbage" })).toMatchObject({ signedIn: false });
  });

  it("refreshes the tokens on request, once, with the refresh cookie", async () => {
    const api = fakeApi(() =>
      Response.json({
        accessToken: mfaToken,
        refreshToken: "refresh-2",
        tokenType: "Bearer",
        expiresIn: 900,
      }),
    );
    const res = await handle(
      browser("/api/session/refresh", { method: "POST", origin: APP, cookies: signedIn }),
      env,
      api.fetch,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ signedIn: true, mfa: true });
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.url).toBe(`${API}/v1/auth/refresh`);
    expect(JSON.parse(String(api.calls[0]?.init.body))).toEqual({ refreshToken: "refresh-1" });
    expect(setCookies(res)[1]).toMatch(/^__Host-gym_rt=refresh-2;/);
  });

  it("signs out when the refresh is refused, and does not call the API without a refresh cookie", async () => {
    const api = fakeApi(() => Response.json({ status: 401 }, { status: 401 }));
    const refused = await handle(
      browser("/api/session/refresh", { method: "POST", origin: APP, cookies: signedIn }),
      env,
      api.fetch,
    );
    expect(refused.status).toBe(401);
    expect(setCookies(refused)).toHaveLength(3);
    expect(setCookies(refused).every((c) => c.endsWith("Max-Age=0"))).toBe(true);

    const none = await handle(
      browser("/api/session/refresh", { method: "POST", origin: APP }),
      env,
      api.fetch,
    );
    expect(none.status).toBe(401);
    expect(api.calls).toHaveLength(1);
  });

  it("refuses a cross-site refresh", async () => {
    const api = fakeApi();
    const res = await handle(
      browser("/api/session/refresh", {
        method: "POST",
        origin: "https://evil.example",
        cookies: signedIn,
      }),
      env,
      api.fetch,
    );
    expect(res.status).toBe(403);
    expect(api.calls).toEqual([]);
  });
});

describe("entrance tablets (kiosks)", () => {
  const KIOSK = "kio.01930000-0000-7000-8000-000000000001.secret";
  const kiosk = { id: "k1", orgId: "o1", branchId: "b1", name: "Door" };

  it("pairs a tablet: checks the token with the API, then keeps it in a cookie the page cannot read", async () => {
    const api = fakeApi(() => Response.json(kiosk));
    const res = await handle(
      browser("/api/kiosk/pair", {
        method: "POST",
        origin: APP,
        body: JSON.stringify({ token: KIOSK }),
      }),
      env,
      api.fetch,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(kiosk);
    expect(api.calls[0]?.url).toBe(`${API}/v1/kiosk`);
    expect(headerOf(api.calls[0], "x-kiosk-token")).toBe(KIOSK);
    expect(setCookies(res)).toEqual([
      `__Host-gym_kiosk=${KIOSK}; Path=/; Secure; SameSite=Strict; HttpOnly; Max-Age=34560000`,
    ]);
  });

  it("keeps no cookie when the API does not know the token", async () => {
    const api = fakeApi(() => Response.json({ detail: "Unknown device" }, { status: 401 }));
    const res = await handle(
      browser("/api/kiosk/pair", { method: "POST", origin: APP, body: '{"token":"kio.x.y"}' }),
      env,
      api.fetch,
    );
    expect(res.status).toBe(401);
    expect(setCookies(res)).toEqual([]);
  });

  it("refuses a pairing without a token, or from another site, without calling the API", async () => {
    const api = fakeApi();
    const empty = await handle(
      browser("/api/kiosk/pair", { method: "POST", origin: APP, body: "{}" }),
      env,
      api.fetch,
    );
    const crossSite = await handle(
      browser("/api/kiosk/pair", {
        method: "POST",
        origin: "https://evil.example",
        body: JSON.stringify({ token: KIOSK }),
      }),
      env,
      api.fetch,
    );
    expect([empty.status, crossSite.status]).toEqual([400, 403]);
    expect(api.calls).toEqual([]);
  });

  it("sends the tablet's token on kiosk calls only, and never a staff token with it", async () => {
    const api = fakeApi();
    const cookies = { ...signedIn, "__Host-gym_kiosk": KIOSK };
    await handle(
      browser("/api/v1/kiosk/check-ins", { method: "POST", origin: APP, cookies, body: "{}" }),
      env,
      api.fetch,
    );
    await handle(browser("/api/v1/orgs/o1/members", { cookies }), env, api.fetch);
    expect(headerOf(api.calls[0], "x-kiosk-token")).toBe(KIOSK);
    expect(headerOf(api.calls[0], "authorization")).toBeNull();
    expect(headerOf(api.calls[1], "x-kiosk-token")).toBeNull();
    expect(headerOf(api.calls[1], "authorization")).toBe(`Bearer ${mfaToken}`);
  });

  it("ignores a kiosk token the page tries to send itself", async () => {
    const api = fakeApi();
    await handle(browser("/api/v1/kiosk", { headers: { "x-kiosk-token": KIOSK } }), env, api.fetch);
    expect(headerOf(api.calls[0], "x-kiosk-token")).toBeNull();
  });
});
