# Screens, flows and API map (build plan B2)

What each app shows, how people move through it, and which `/v1` endpoints each step calls. Use it to design
the screens (B3 to B5) and to build them (Stage C). Endpoint details: `apps/api/openapi.json` (import it in
Bruno or Postman). Checked against API v1.0.0 (tag `api-v1.0.0`). Paths below leave out the `/v1` prefix.

Scope is P1: Gym OS for owners and staff, the member app basics, the gym's public page and the platform admin
console. Coach workspace and brand marketplace come later.

## 1. Who uses what

| App           | People                                     | Platform                         |
| ------------- | ------------------------------------------ | -------------------------------- |
| Member app    | Members                                    | Expo (Android first, then iOS)   |
| Gym OS        | Owner, manager, front desk, trainer        | Next.js web, laptop and tablet   |
| Kiosk         | A tablet at the entrance, no person signed | Gym OS page in kiosk mode        |
| Gym page      | Anyone (no sign-in)                        | Next.js, public, search-friendly |
| Admin console | Platform staff                             | Next.js web                      |

Sign-in is the same everywhere: email code or Google (text messages are off until DLT registration, ADR 020).
Staff must also pass two-step verification (authenticator app).

## 2. Navigation

### Member app: four tabs

| Tab     | What it holds                                                             | Main endpoints                                                                                            |
| ------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Home    | Gym pass (QR), membership and dues, how busy the gym is, next class       | `GET /me/gyms`, `GET /me/gyms/{orgId}/pass`, `…/memberships`, `…/balance`, `…/occupancy`, `…/bookings`    |
| Train   | Workout logger, exercise library, personal records, body measurements     | `GET /exercises`, `POST /me/sync`, `GET /me/workouts`, `GET /me/personal-records`, `GET /me/body-metrics` |
| Book    | Class timetable, my bookings, waitlist                                    | `GET …/sessions`, `POST …/sessions/{id}/bookings`, `POST …/bookings/{id}/cancel`                          |
| Profile | Profile, gyms, notifications, privacy (export, delete), devices, sign-out | `GET/PATCH /me`, `…/notification-preferences`, `/me/consents`, `/me/privacy/*`, `/auth/sessions`          |

The plan's fifth tab, Community, has no backend in P1: leave it out of the pilot. With several gyms, a gym
switcher sits at the top of Home and Book.

### Gym OS: side menu by role

| Menu item  | Owner |     Manager      | Front desk | Trainer | Main endpoints                                                          |
| ---------- | :---: | :--------------: | :--------: | :-----: | ----------------------------------------------------------------------- |
| Dashboard  |   ✓   |        ✓         |            |         | `GET /orgs/{orgId}/reports/summary`                                     |
| Front desk |   ✓   |        ✓         |     ✓      |         | `POST …/branches/{id}/check-ins`, `GET …/members?q=`, `GET …/occupancy` |
| Members    |   ✓   |        ✓         |     ✓      |         | `/orgs/{orgId}/members/*`, memberships, invoices, balance               |
| Leads      |   ✓   |        ✓         |     ✓      |         | `/orgs/{orgId}/leads/*`, `/orgs/{orgId}/tasks`                          |
| Classes    |   ✓   |        ✓         | view, book |  view   | `/orgs/{orgId}/classes`, `/sessions`, bookings, attendance, PT sessions |
| Plans      |   ✓   |        ✓         |    view    |         | `/orgs/{orgId}/plans`                                                   |
| Reports    |   ✓   |        ✓         |            |         | `/orgs/{orgId}/reports/{revenue,dues,attendance,retention}`             |
| Staff      |   ✓   |   invites only   |            |         | `/orgs/{orgId}/staff`, `/invites`                                       |
| Settings   |   ✓   | branches, kiosks |            |         | `PATCH /orgs/{orgId}`, branches, kiosks, support access                 |

Trainers also mark attendance and book personal training. A branch switcher sits in the top bar
(`GET /orgs/{orgId}/branches` returns only the branches the person may use). A person who works at several
gyms picks one after sign-in (`GET /orgs`). Hide what a role cannot do; the API refuses it anyway (403).

## 3. Member app flows

**M1. Sign in and first start**

1. Enter email: `POST /auth/otp/request` (`channel: "email"`). Or "Continue with Google":
   `POST /auth/social/google`.
2. Enter the 6-digit code: `POST /auth/otp/verify`. The account is created on first sign-in.
3. Name: `PATCH /me`. Consents (marketing, health data): `POST /me/consents`.
4. Push permission: `POST /me/devices` with the Expo token.
5. Gyms: `GET /me/gyms`. Empty list: "Ask your gym to add this email to your membership" (members are linked
   by the verified email or phone the gym has on file). One gym: go to Home. Several: pick one.

Keep tokens in secure storage; on a 401 call `POST /auth/refresh` once, then sign in again.

**M2. Home**

- Pass: `GET /me/gyms/{orgId}/pass`, then show `qrPrefix` + the current TOTP code as a QR, new every `period`
  seconds. Works offline once fetched.
- How busy: `GET …/occupancy` (per branch).
- Next class: the first upcoming item of `GET …/bookings`.
- Membership (plan, end date, status): `GET …/memberships`. What I owe: `GET …/balance`.

**M3. Check in at the gym**

1. The member opens the pass; the kiosk tablet scans it: `POST /kiosk/check-ins` (kiosk token, not the
   member's).
2. The kiosk shows green with the member, or red with the reason: `invalid_code`, `code_already_used`,
   `no_active_membership`, `membership_paused`, `wrong_branch`, `dues_unpaid`. A refusal is a normal 200
   answer with `allowed: false`.
3. Leaving: `POST /me/gyms/{orgId}/check-out` (optional; people still inside are checked out after 3 hours).

**M4. Book a class**

1. Timetable: `GET …/sessions` (next 7 days, places left, my booking).
2. Book: `POST …/sessions/{sessionId}/bookings`. Full: the member joins the waitlist; the answer says which.
3. Cancel: `POST …/bookings/{bookingId}/cancel`. Inside the class's window it counts as late: say so first.
4. Waitlist promotion and class reminders arrive as push and email.

**M5. Log a workout (offline first)**

1. Exercise library: `GET /exercises?q=` (keep a copy on the phone).
2. Workouts, sets and body measurements are written on the phone first, then uploaded in batches:
   `POST /me/sync` (safe to retry).
3. History: `GET /me/workouts`; records: `GET /me/personal-records`; measurements: `GET /me/body-metrics`.

**M6. Pay dues and renew**

1. Invoices: `GET /me/gyms/{orgId}/invoices` (unpaid first in the design: `status` is `issued` or
   `partially_paid`). Receipt: `GET …/invoices/{invoiceId}/pdf`.
2. Pay: `POST …/invoices/{invoiceId}/pay-online`, or `POST …/pay-autopay` to pay and switch on UPI AutoPay for
   renewals. Open Razorpay Checkout with the answer; the result arrives by webhook, so reload the invoice
   until it is `paid`. Renewal invoices appear by themselves before a membership ends.
3. AutoPay: `GET /me/gyms/{orgId}/autopay` (404: none), turn it off with `DELETE` (the gym sees the same).

**M7. Settings and privacy**

- Notifications per gym: `GET/PATCH …/notification-preferences`.
- Signed-in devices: `GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `POST /auth/logout-all`.
- Download my data: `POST /me/privacy/exports`, then `GET /me/privacy/requests` until it is ready, then
  `GET /me/privacy/exports/{id}`.
- Delete my account: `POST /me/privacy/erasure` (confirm twice; it signs out everywhere).
- Sign out: `DELETE /me/devices/{id}`, then `POST /auth/logout`.

## 4. Gym OS flows

**G1. Owner registers the gym**

1. Sign in (as M1), then set up two-step verification: `POST /auth/mfa/totp/setup`, scan the QR, then
   `POST /auth/mfa/totp/confirm` (show the 10 recovery codes once and ask the owner to save them).
2. Gym and first branch: `POST /orgs`.
3. More branches: `POST /orgs/{orgId}/branches`. GSTIN, time zone, public page: `PATCH /orgs/{orgId}`.
4. Plans: `POST /orgs/{orgId}/plans` (price, GST, joining fee, freeze rules, branches).
5. Existing members from a spreadsheet: `POST /orgs/{orgId}/member-imports`, then
   `GET …/member-imports/{id}` until done; show row-by-row problems.
6. Staff: `POST /orgs/{orgId}/invites` (by email while SMS is off).
7. Entrance tablet: `POST …/branches/{id}/kiosks`. The token is shown once: show it as a QR the tablet scans.

Show the gym's KYC status (`kycStatus`) from the platform's review; online payments do not depend on it yet.

**G2. Staff member joins**: open the invite email, sign in, `POST /invites/accept`, set up two-step
verification (as G1 step 1). Every later sign-in: code, then `POST /auth/mfa/verify`.

**G3. Walk-in joins at the desk**

1. Search first, to avoid duplicates: `GET /orgs/{orgId}/members?q=<phone or name>`.
2. New member: `POST /orgs/{orgId}/members`. Add the email: that is how the app finds them.
3. Plan: `POST …/members/{memberId}/memberships` (from today or a later date); this creates the invoice.
4. Payment:
   - Cash, UPI to the gym's QR, card machine: `POST …/invoices/{invoiceId}/payments` with an
     `Idempotency-Key`. Create the key when the screen opens, so a double tap cannot record twice.
   - Online: `POST …/invoices/{id}/pay-online`, or with AutoPay for renewals `POST …/pay-autopay`; open
     Razorpay Checkout with the answer. The result arrives by webhook: reload the invoice until it is paid.
5. Receipt: `GET …/invoices/{invoiceId}/pdf` (print or share).

**G4. Front desk check-in**

- Scan or search the member, then `POST …/branches/{branchId}/check-ins` (same rules as the kiosk).
- Red with `dues_unpaid`: show the amount (`GET …/members/{id}/balance`) and offer to take payment (G3 step 4).
- Who is inside: `GET /orgs/{orgId}/occupancy`; check someone out: `POST …/check-ins/{id}/check-out`.

**G5. A member's profile** (one screen with tabs)

| Tab         | Endpoints                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------- |
| Details     | `GET/PATCH …/members/{memberId}`                                                            |
| Memberships | `GET …/memberships`; actions `freeze`, `unfreeze`, `change-plan`, `cancel` (owner, manager) |
| Payments    | `GET …/invoices`, `GET …/balance`, `GET …/invoices/{id}/payments`; refunds (owner, manager) |
| AutoPay     | `GET/DELETE …/members/{memberId}/autopay`                                                   |
| Visits      | `GET …/members/{memberId}/check-ins`                                                        |
| Messages    | `GET …/members/{memberId}/notifications`                                                    |

**G6. Dues follow-up**: `GET /orgs/{orgId}/reports/dues` (grouped by days overdue), open a member, then take
payment or start an online payment (G3 step 4). Reminders also go out by themselves.

**G7. Classes**

1. Weekly timetable: `POST …/branches/{branchId}/classes`, `PATCH /classes/{id}`, `POST /classes/{id}/archive`.
2. Sessions: `GET /orgs/{orgId}/sessions`; cancel one: `POST /sessions/{id}/cancel` (members are told).
3. Roster: `GET /sessions/{id}/bookings`; book a member: `POST /sessions/{id}/bookings`; attendance:
   `POST /bookings/{id}/attendance`.
4. Personal training: `POST …/branches/{branchId}/pt-sessions` (refused when the trainer is busy).

**G8. Leads**: pipeline board from `GET /orgs/{orgId}/leads?stage=`; add `POST /leads`; move or lose (with a
reason) `PATCH /leads/{id}`; trial visit `POST /leads/{id}/trial`; follow-ups `GET /tasks?mine=true` and
`POST /tasks/{id}/complete`; joins `POST /leads/{id}/convert`, then G3 step 3. Enquiries from the gym page
arrive as leads.

**G9. Reports** (owner, manager): dashboard `summary`; `revenue` (per day and payment method), `dues`,
`attendance` (weekday × hour heatmap), `retention` (cohorts). All in the gym's time zone.

**G10. Staff and security**: list `GET /staff`; change role or branches `PATCH /staff/{id}`; remove
`DELETE /staff/{id}`; pending invites `GET/DELETE /invites`. Support access for the platform team (owner):
`POST/GET/DELETE /support-access`.

## 5. Gym page and admin console

- **Gym page** (`/g/{slug}` on the web app): `GET /public/gyms/{slug}`, `GET …/schedule`, enquiry form
  `POST …/enquiries` (needs consent to be contacted). Shown only once the owner publishes it.
- **Admin console**: gyms and their KYC `GET /admin/gyms`, `PATCH /admin/gyms/{id}/kyc`; feature switches
  `GET /admin/flags`, `PUT /admin/flags/{key}`.

## 6. API gaps

Found while mapping. Each is an additive v1 change (new endpoints or fields only).

| #   | Gap                                                                                                      | Needed by                 | Priority      |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------- | ------------- |
| G1  | Done: `GET /me/gyms/{orgId}/memberships`.                                                                | Member Home (M2)          | Done          |
| G2  | Done: `GET /me/gyms/{orgId}/invoices`, `…/invoices/{id}/pdf`, `…/balance`.                               | Member Home, Pay (M2, M6) | Done          |
| G3  | Done: `POST …/invoices/{id}/pay-online`, `…/pay-autopay`; `GET`/`DELETE /me/gyms/{orgId}/autopay`.       | Pay (M6)                  | Done          |
| G4  | Done: the `GET /me/gyms` description now names verified email as well as phone.                          | API docs                  | Done          |
| G5  | No uploads: gym logo and colours, member photos, exercise videos (`mediaKey` has no upload or address).  | Gym set-up, profiles      | After pilot   |
| G6  | No in-app inbox for members (staff see a member's messages; the member cannot).                          | Member app                | After pilot   |
| G7  | Members cannot ask for a freeze or cancellation in the app; only staff can do it.                        | Member app                | After pilot   |
| G8  | No join by invite link, QR or code; linking needs the gym to have the member's email or phone.           | Member onboarding         | After pilot   |
| G9  | No broadcast messages or segments (only the automatic journeys: renewal, class reminder, inactive).      | Gym OS messaging          | After pilot   |
| G10 | No member tags or documents (free-text notes only); no health questionnaire (PAR-Q) answers.             | Members, onboarding       | After pilot   |
| G11 | No list of a day's payments per staff member (cash drawer closing); `reports/revenue` gives totals only. | Front desk                | Ask gyms (B1) |

G1 to G4 were built after v1.0.0 as additive changes (tests: `apps/api/test/my-billing.e2e.test.ts`).

## 7. Questions for the gym interviews (B1)

1. How do members pay today: cash, UPI to the gym's QR, card? Would they set up AutoPay?
2. Does the desk close a cash drawer each day? (decides G11)
3. What matters most to members: the pass and dues, class booking, or the workout logger?
4. Is there a tablet or spare phone for the entrance, or does the desk check people in?
5. Do members ask to freeze in person, or would they use the app? (decides G7)
6. What do owners look at first every morning? (the dashboard)
7. Hindi, English or both on screen?
