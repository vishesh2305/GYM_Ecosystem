# 021. Gym OS web app: a single-page app on Cloudflare Workers, tokens kept in cookies

- Status: accepted
- Date: 2026-12-06

## Context

Gym OS is the web app for owners and staff (build plan stage C). It needs a free host that allows
commercial use: there is no budget yet (ADR 020). The API signs people in with an access token (15 minutes)
and a refresh token (30 days) that rotates. Using a refresh token twice revokes the whole session. Staff calls
need two-step verification (`amr` includes `mfa`). A browser page should never hold tokens where scripts can
read them.

## Decision

- **Vite, React 19, React Router, TanStack Query, Tailwind with shadcn/ui** in `apps/gym-os`. It is a
  single-page app: every screen is behind sign-in, so server rendering gains nothing. API calls use the typed
  client from `@gym/contracts`, so the app and the API cannot drift apart.
- **Cloudflare Workers** hosts it: static files are free and unlimited, the free plan allows commercial use,
  and Cloudflare serves from cities in India. Vercel's free plan was rejected because it is for
  non-commercial use only.
- **The Worker sits between the page and the API** (`worker/proxy.ts`). The page calls `/api/v1/…` on its own
  address. The Worker forwards the call with the access token from an `httpOnly` cookie. After sign-in steps
  it keeps the tokens in `__Host-` cookies (`Secure`, `SameSite=Strict`) and gives the page only
  `{signedIn, mfa, expiresAt}`. Writes must carry the app's own `Origin`, so other sites cannot make them.
  No CORS is needed, because the browser only talks to its own address.
- **Refreshing is the page's job, one at a time.** The Worker never refreshes on its own. The page calls
  `/api/session/refresh` under the browser-wide Web Locks API lock `gym-session-refresh`. A tab that waited
  for the lock skips the call if another tab has already refreshed (the readable `__Host-gym_exp` cookie
  moved). This keeps two tabs from using the same refresh token (`src/lib/session.ts`).
- **Entrance tablets (`/kiosk`) sign in as a device, not as staff.** Settings creates a kiosk (ADR 013) and
  shows its token once, as a QR code of `/kiosk#pair=<token>` and as text. The tablet posts it to
  `/api/kiosk/pair`; the Worker checks it with `GET /v1/kiosk` and keeps it in the `httpOnly` cookie
  `__Host-gym_kiosk` (400 days). The Worker sends it as `x-kiosk-token` on `/v1/kiosk/*` calls only, and
  never sends a staff token there. Removing the tablet in Settings sends it back to its set-up screen.
- **Page headers** come from `public/_headers`: a strict Content Security Policy (scripts from the app only,
  no framing), HSTS, and long caching for hashed assets.

## Consequences

- The Workers free plan allows 100,000 requests a day, with 10 ms of CPU per request. That is plenty for
  pilot gyms. Each API call counts once; static files do not count.
- Calls go page → Cloudflare → Render (Singapore) → Supabase (Mumbai). The Worker adds a few milliseconds.
- `APP_URL` on the API must be the Gym OS address, because invite emails link to `APP_URL/invite/<token>`.
- The member app (Expo) does not use the Worker. It keeps its tokens in the phone's secure storage.
- Signed-out calls through the Worker (sign-in codes, refreshes) reach the API from Cloudflare's Worker
  addresses, so they share one per-address request limit (300 a minute). Signed-in calls are limited per
  person. Ample for pilot gyms; if it ever is not, the Worker can prove itself to the API with a shared
  secret and pass the person's address.
