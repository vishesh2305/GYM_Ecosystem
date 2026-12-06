// Load test of the busiest journeys (build plan A18): kiosk check-in and check-out, class booking, sign-in,
// payment notifications and the member app's home screen, each at a steady arrival rate. Fails when p95 is
// 300 ms or more, or more than 0.1% of requests fail. How to run it, and what it needs: infra/load/README.md.
import { check, fail } from "k6";
import crypto from "k6/crypto";
import http from "k6/http";
import { Rate } from "k6/metrics";

const env = (name, fallback) => __ENV[name] || fallback || fail(`${name} is not set`);
const BASE = env("BASE_URL").replace(/\/$/, "");
const PROFILE = env("PROFILE", "smoke");

// Per minute. "peak" is twice the design point (50,000 check-ins a minute, product plan); the other
// journeys are assumed shares of that check-in traffic. Any rate can be overridden, e.g. CHECKINS_PER_MIN.
const PROFILES = {
  smoke: { duration: "20s", checkins: 60, bookings: 30, logins: 12, webhooks: 12, home: 60 },
  pilot: { duration: "5m", checkins: 600, bookings: 120, logins: 60, webhooks: 30, home: 600 },
  peak: {
    duration: "10m",
    checkins: 100000,
    bookings: 20000,
    logins: 5000,
    webhooks: 5000,
    home: 50000,
  },
};
const profile =
  PROFILES[PROFILE] || fail(`PROFILE must be one of ${Object.keys(PROFILES).join(", ")}`);
const perMinute = (name) => Number(__ENV[`${name.toUpperCase()}_PER_MIN`] || profile[name]);

const scenario = (name) => {
  const rate = perMinute(name);
  // About one second per iteration; twice that in reserve.
  const vus = Math.max(2, Math.ceil(rate / 60) * 2);
  return {
    executor: "constant-arrival-rate",
    exec: name,
    rate,
    timeUnit: "1m",
    duration: profile.duration,
    preAllocatedVUs: vus,
    maxVUs: vus * 2,
  };
};

export const options = {
  setupTimeout: "10m",
  scenarios: Object.fromEntries(
    ["checkins", "bookings", "logins", "webhooks", "home"].map((n) => [n, scenario(n)]),
  ),
  thresholds: {
    http_req_duration: ["p(95)<300"],
    http_req_failed: ["rate<0.001"],
    checks: ["rate>0.999"],
  },
};

const admitted = new Rate("checkins_admitted");
const json = (extra = {}) => ({ headers: { "content-type": "application/json", ...extra } });
const bearer = (token, extra = {}) => ({ headers: { authorization: `Bearer ${token}` }, ...extra });

/**
 * Demo members with a running membership (packages/db/src/seed.ts: member i, from 0, is active when
 * i % 10 < 7), phone +9199100<i+1 in 5 digits>. Each must be listed in OTP_TEST_NUMBERS with LOAD_OTP.
 */
function demoPhones(count) {
  const phones = [];
  for (let i = 0; phones.length < count && i < 200; i++)
    if (i % 10 < 7) phones.push(`+9199100${String(i + 1).padStart(5, "0")}`);
  return phones;
}

function signIn(phone) {
  const asked = http.post(
    `${BASE}/v1/auth/otp/request`,
    JSON.stringify({ channel: "sms", phone }),
    json(),
  );
  const verified = http.post(
    `${BASE}/v1/auth/otp/verify`,
    JSON.stringify({
      challengeId: asked.json("challengeId"),
      code: env("LOAD_OTP"),
      deviceName: "Load test",
    }),
    json(),
  );
  return verified.status === 200 ? verified.json("accessToken") : undefined;
}

export function setup() {
  const phones = demoPhones(Number(env("MEMBERS", "50")));
  const refused = [];
  const members = phones.flatMap((phone) => {
    const token = signIn(phone);
    if (!token) fail(`could not sign in ${phone}: is it in OTP_TEST_NUMBERS with LOAD_OTP?`);
    const orgId = http.get(`${BASE}/v1/me/gyms`, bearer(token)).json("0.orgId");
    const pass = http.get(`${BASE}/v1/me/gyms/${orgId}/pass`, bearer(token)).json();
    const member = { phone, token, orgId, pass };
    // Keep only members the kiosk lets in today: a seeded membership may have ended since it was loaded.
    const scanned = scan(member);
    if (!scanned.json("allowed")) {
      refused.push(`${phone}: ${scanned.status} ${scanned.json("reason") ?? scanned.body}`);
      return [];
    }
    http.post(`${BASE}/v1/me/gyms/${orgId}/check-out`, null, bearer(token));
    return [member];
  });
  if (!members.length) fail(`no demo member may come in today (${refused.join("; ")})`);
  const { token, orgId } = members[0];
  const sessions = http
    .get(`${BASE}/v1/me/gyms/${orgId}/sessions`, bearer(token))
    .json()
    .map((s) => s.id);
  if (!sessions.length) fail("the demo gym has no sessions: load it with seed-demo");
  return { members, sessions };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** RFC 4648 base32 to bytes. */
function base32(text) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const out = [];
  let bits = 0;
  let value = 0;
  for (const c of text.replace(/=+$/, "").toUpperCase()) {
    value = ((value << 5) | alphabet.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out).buffer;
}

/** The code the member app shows on its pass (RFC 6238 TOTP, SHA-1). */
function totp({ secret, digits, period }) {
  const message = new Uint8Array(8);
  let counter = Math.floor(Date.now() / 1000 / period);
  for (let i = 7; i >= 0; i--) {
    message[i] = counter & 0xff;
    counter = Math.floor(counter / 256);
  }
  const hash = crypto
    .hmac("sha1", base32(secret), message.buffer, "hex")
    .match(/../g)
    .map((h) => parseInt(h, 16));
  const o = hash[hash.length - 1] & 0xf;
  const n = ((hash[o] & 0x7f) << 24) | (hash[o + 1] << 16) | (hash[o + 2] << 8) | hash[o + 3];
  return String(n % 10 ** digits).padStart(digits, "0");
}

const scan = (m) =>
  http.post(
    `${BASE}/v1/kiosk/check-ins`,
    JSON.stringify({ code: m.pass.qrPrefix + totp(m.pass) }),
    json({ "x-kiosk-token": env("KIOSK_TOKEN") }),
  );

export function checkins({ members }) {
  const m = pick(members);
  const scanned = scan(m);
  // A code is single use: a member scanned twice within one 30-second period is turned away, correctly.
  check(scanned, {
    "kiosk answered": (r) =>
      r.status === 200 && (r.json("allowed") === true || r.json("reason") === "code_already_used"),
  });
  const allowed = scanned.status === 200 && scanned.json("allowed") === true;
  admitted.add(allowed);
  if (allowed) {
    const out = http.post(`${BASE}/v1/me/gyms/${m.orgId}/check-out`, null, bearer(m.token));
    check(out, { "checked out": (r) => r.status === 200 });
  }
}

export function bookings({ members, sessions }) {
  const m = pick(members);
  // Booking again returns the place already held (201). 400: the session is random, so the membership may
  // not cover its date or branch, or it has just started; the gym's rules refusing it is a right answer.
  const booked = http.post(
    `${BASE}/v1/me/gyms/${m.orgId}/sessions/${pick(sessions)}/bookings`,
    null,
    bearer(m.token, { responseCallback: http.expectedStatuses(201, 400) }),
  );
  check(booked, {
    "booked, or refused by the membership rules": (r) =>
      r.status === 201 || (r.status === 400 && /membership|plan|started|dues/i.test(r.body)),
  });
  if (booked.status === 201) {
    const cancelled = http.post(
      `${BASE}/v1/me/gyms/${m.orgId}/bookings/${booked.json("id")}/cancel`,
      null,
      bearer(m.token),
    );
    check(cancelled, { "booking cancelled": (r) => r.status === 200 });
  }
}

export function logins({ members }) {
  const token = signIn(pick(members).phone);
  check(token, { "signed in": (t) => Boolean(t) });
  if (token) http.post(`${BASE}/v1/auth/logout`, null, bearer(token));
}

export function webhooks({ members }) {
  // A well-formed event for a payment that does not exist: verified, parsed, looked up, then ignored.
  const body = JSON.stringify({
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_load",
          order_id: "order_load",
          amount: 100,
          notes: { tenantId: members[0].orgId, paymentId: "00000000-0000-7000-8000-00000000c0de" },
        },
      },
    },
  });
  const signature = crypto.hmac("sha256", env("WEBHOOK_SECRET"), body, "hex");
  const res = http.post(
    `${BASE}/v1/webhooks/razorpay`,
    body,
    json({ "x-razorpay-signature": signature }),
  );
  check(res, { "notification accepted": (r) => r.status === 200 });
}

export function home({ members }) {
  const m = pick(members);
  const responses = http.batch([
    ["GET", `${BASE}/v1/me/gyms`, null, bearer(m.token)],
    ["GET", `${BASE}/v1/me/gyms/${m.orgId}/pass`, null, bearer(m.token)],
    ["GET", `${BASE}/v1/me/gyms/${m.orgId}/sessions`, null, bearer(m.token)],
    ["GET", `${BASE}/v1/me/gyms/${m.orgId}/bookings`, null, bearer(m.token)],
  ]);
  check(responses, { "home screen loaded": (rs) => rs.every((r) => r.status === 200) });
}
