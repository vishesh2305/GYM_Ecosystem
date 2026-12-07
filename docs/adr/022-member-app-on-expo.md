# 022. Member app: Expo (React Native), tokens in secure storage, payments through a Gym OS page

- Status: accepted
- Date: 2026-12-07

## Context

Members need their gym pass (a QR code the entrance tablet scans, ADR 013), class bookings, invoices and online
payment, and their privacy controls (ADR 018). The build plan names Expo. A phone app was chosen over a web app:
the pass must work without a connection at the door, and push notifications and store listings come later.
The API already has every member route (`/v1/me/…`); the app adds no new API.

## Decision

- **Expo SDK 58 with Expo Router** in `apps/member` (routes in `src/app`). API calls use the typed client from
  `@gym/contracts`, like Gym OS. Screens: sign-in by email code, gym picker (skipped when there is one gym),
  then tabs Pass, Classes, Payments, Profile.
- **Tokens live in the phone's secure storage** (`expo-secure-store`; Keychain on iOS, Keystore on Android).
  The app calls the API directly with a bearer token; there is no Worker in between. Refreshing runs one at a
  time inside the app (`src/lib/session.ts`), because the API revokes the session when a refresh token is used
  twice. A refused refresh signs the member out; no network keeps them signed in. The web build (used only
  for development) keeps tokens in `localStorage`.
- **The pass works offline.** The app saves the pass secret from `GET /v1/me/gyms/{orgId}/pass` in secure
  storage and makes the code itself: `gp1.<memberId>.<8-digit TOTP>` (HMAC-SHA1, 30 seconds, RFC 6238), the
  same code the kiosk checks.
- **Payments open Razorpay Checkout on a Gym OS page.** Razorpay's React Native SDK needs a custom native build
  and does not run in Expo Go. The app asks the API for an order (`payMyInvoiceOnline`), then opens
  `<Gym OS>/pay#key=…&order=…&amount=…&name=…&back=…` in the phone's browser (`openAuthSessionAsync`).
  The page loads `checkout.js` and returns to the app when the payment is done. The payment is recorded from
  Razorpay's webhook, never from the page; the app checks the invoice again for a minute after it returns.
  The page sends people back only to the app's own schemes (`gymmember:`, `exp:`, `exps:`) or
  `http://localhost`, never to another website. Its CSP (`public/_headers`, rule `/pay`) allows Razorpay's
  script, frames and API, and nothing else is loosened.
- **Settings** come from `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_PAY_PAGE_URL`; without them the app uses the
  live Render API and the live Gym OS page.

## Consequences

- Browsers call the API from another origin in development (Expo web), so the API's CORS allows every method
  it serves (`PATCH` and `DELETE` were missing). Phones do not use CORS.
- Not built yet: Google sign-in, UPI AutoPay set-up, push notifications, invoice PDFs, visit history, Hindi.
- The bundle id `app.gymplatform.member` is a placeholder until the business has a domain and store accounts.
  Store builds need EAS (Expo's build service, free tier) and the Apple ($99 a year) and Google Play ($25 once)
  accounts.
