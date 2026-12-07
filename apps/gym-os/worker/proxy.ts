/**
 * The Worker in front of the API (ADR 021). The page calls /api/v1/… on its own address; this forwards the
 * call to the API with the access token taken from an httpOnly cookie, so page scripts never see a token.
 *
 * It never refreshes tokens on its own: the API revokes the whole session when a refresh token is used
 * twice, so parallel requests must not race. The page refreshes through /api/session/refresh under a
 * browser-wide lock (src/lib/session.ts).
 */

export interface Env {
  API_URL: string;
}

const ACCESS = "__Host-gym_at";
const REFRESH = "__Host-gym_rt";
/** Readable by the page: when the access token expires (ms), so tabs know whether a refresh is needed. */
const EXPIRES = "__Host-gym_exp";
/** An entrance tablet's device token (ADR 013), set once when the tablet is paired. */
const KIOSK = "__Host-gym_kiosk";
/** Browsers keep a cookie at most 400 days; a tablet is paired again after that. */
const KIOSK_MAX_AGE = 400 * 24 * 3600;
/** The API keeps refresh tokens 30 days (REFRESH_TOKEN_TTL_DAYS); an older cookie would be refused anyway. */
const REFRESH_MAX_AGE = 30 * 24 * 3600;

/** Answers that carry a token pair: the tokens go into cookies, the rest goes to the page. */
const SIGN_IN = new Set([
  "/v1/auth/otp/verify",
  "/v1/auth/mfa/verify",
  "/v1/auth/social/google",
  "/v1/auth/social/apple",
]);
const SIGN_OUT = new Set(["/v1/auth/logout", "/v1/auth/logout-all"]);
const REQUEST_HEADERS = ["accept", "accept-language", "content-type", "idempotency-key"];
const RESPONSE_HEADERS = [
  "content-type",
  "content-disposition",
  "cache-control",
  "retry-after",
  "x-request-id",
];
const READS = new Set(["GET", "HEAD"]);

type TokenPair = { accessToken: string; refreshToken: string; expiresIn: number };
type SessionView = { signedIn: boolean; mfa: boolean; expiresAt: number | null };

export async function handle(request: Request, env: Env, doFetch: typeof fetch = fetch) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, "");

  if (!READS.has(request.method) && request.headers.get("origin") !== url.origin)
    return problem(403, "Cross-site request refused");
  const cookies = parseCookies(request.headers.get("cookie"));

  if (path === "/session" && request.method === "GET")
    return Response.json(view(cookies[ACCESS]), { headers: noStore });
  if (path === "/session/refresh" && request.method === "POST")
    return refresh(cookies[REFRESH], env, doFetch);
  if (path === "/kiosk/pair" && request.method === "POST") return pairKiosk(request, env, doFetch);
  // The refresh token never leaves the Worker; refreshing is /api/session/refresh.
  if (!path.startsWith("/v1/") || path === "/v1/auth/refresh") return problem(404, "Not found");

  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Kiosk calls carry the tablet's token and nothing of a staff session that may share the browser.
  const kiosk = cookies[KIOSK];
  const access = cookies[ACCESS];
  if (path === "/v1/kiosk" || path.startsWith("/v1/kiosk/")) {
    if (kiosk) headers.set("x-kiosk-token", kiosk);
  } else if (access) headers.set("authorization", `Bearer ${access}`);

  let res: Response;
  try {
    res = await doFetch(`${env.API_URL}${path}${url.search}`, {
      method: request.method,
      headers,
      ...(!READS.has(request.method) && { body: await request.arrayBuffer() }),
    });
  } catch {
    return problem(502, "The server could not be reached. Please try again in a minute.");
  }

  if (SIGN_IN.has(path) && res.ok) {
    const {
      accessToken,
      refreshToken,
      tokenType: _,
      expiresIn,
      ...rest
    } = (await res.json()) as TokenPair & { tokenType: string } & Record<string, unknown>;
    const pair = { accessToken, refreshToken, expiresIn };
    return Response.json({ ...rest, ...view(accessToken) }, { headers: withCookies(store(pair)) });
  }

  const out = new Headers(noStore);
  for (const name of RESPONSE_HEADERS) {
    const value = res.headers.get(name);
    if (value) out.set(name, value);
  }
  if (SIGN_OUT.has(path)) for (const c of clear()) out.append("set-cookie", c);
  return new Response(res.body, { status: res.status, headers: out });
}

async function refresh(refreshToken: string | undefined, env: Env, doFetch: typeof fetch) {
  const signedOut = () =>
    Response.json(
      { signedIn: false, mfa: false, expiresAt: null },
      { status: 401, headers: withCookies(clear()) },
    );
  if (!refreshToken) return signedOut();
  let res: Response;
  try {
    res = await doFetch(`${env.API_URL}/v1/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    return problem(502, "The server could not be reached. Please try again in a minute.");
  }
  if (!res.ok) return signedOut();
  const pair = (await res.json()) as TokenPair;
  return Response.json(view(pair.accessToken), { headers: withCookies(store(pair)) });
}

/** Check a tablet's token with the API; only a token the API knows is kept, in a cookie scripts cannot read. */
async function pairKiosk(request: Request, env: Env, doFetch: typeof fetch) {
  const body = (await request.json().catch(() => ({}))) as { token?: unknown };
  if (typeof body.token !== "string" || !body.token.startsWith("kio."))
    return problem(400, "That is not a tablet code.");
  let res: Response;
  try {
    res = await doFetch(`${env.API_URL}/v1/kiosk`, {
      headers: { accept: "application/json", "x-kiosk-token": body.token },
    });
  } catch {
    return problem(502, "The server could not be reached. Please try again in a minute.");
  }
  if (!res.ok)
    return new Response(res.body, {
      status: res.status,
      headers: {
        "content-type": res.headers.get("content-type") ?? "application/json",
        ...noStore,
      },
    });
  return Response.json(await res.json(), {
    headers: withCookies([cookie(KIOSK, body.token, KIOSK_MAX_AGE, true)]),
  });
}

/** What the page may know about the session, read (not verified: the API does that) from the token. */
function view(accessToken: string | undefined): SessionView {
  const claims = accessToken ? decodeClaims(accessToken) : undefined;
  if (!claims || typeof claims.exp !== "number")
    return { signedIn: false, mfa: false, expiresAt: null };
  return {
    signedIn: true,
    mfa: Array.isArray(claims.amr) && claims.amr.includes("mfa"),
    expiresAt: claims.exp * 1000,
  };
}

function decodeClaims(token: string): { exp?: unknown; amr?: unknown } | undefined {
  try {
    const payload = token.split(".")[1] ?? "";
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof claims === "object" && claims !== null ? claims : undefined;
  } catch {
    return undefined;
  }
}

const noStore = { "cache-control": "no-store" };

function cookie(name: string, value: string, maxAge: number, httpOnly: boolean) {
  const flags = `Path=/; Secure; SameSite=Strict${httpOnly ? "; HttpOnly" : ""}`;
  return `${name}=${value}; ${flags}; Max-Age=${maxAge}`;
}

function store(pair: TokenPair): string[] {
  return [
    cookie(ACCESS, pair.accessToken, pair.expiresIn, true),
    cookie(REFRESH, pair.refreshToken, REFRESH_MAX_AGE, true),
    cookie(EXPIRES, String(Date.now() + pair.expiresIn * 1000), REFRESH_MAX_AGE, false),
  ];
}

function clear(): string[] {
  return [cookie(ACCESS, "", 0, true), cookie(REFRESH, "", 0, true), cookie(EXPIRES, "", 0, false)];
}

function withCookies(cookies: string[]) {
  const headers = new Headers(noStore);
  for (const c of cookies) headers.append("set-cookie", c);
  return headers;
}

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header?.split(";") ?? []) {
    const eq = part.indexOf("=");
    if (eq > 0) out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}

/** An RFC 9457 problem, like the API's own errors, so the page handles both the same way. */
function problem(status: number, detail: string) {
  return Response.json(
    { type: "about:blank", title: detail, status, detail },
    { status, headers: { "content-type": "application/problem+json", ...noStore } },
  );
}
