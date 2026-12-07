/** Rules the front desk screens rely on: money typed by people, dates in the gym's time zone, plain words. */

/** "₹1,500.50" → 150050 paise; null when it is not an amount (at most 2 decimals, never negative). */
export function parseRupees(text: string): number | null {
  const plain = text.replace(/[₹,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(plain);
  if (!match) return null;
  const [, whole = "0", fraction = ""] = match;
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** 150050 → "1500.50", 150000 → "1500": for putting an amount back into a field. */
export function paiseToRupees(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(whole) : `${whole}.${String(rest).padStart(2, "0")}`;
}

/** What is still owed on an invoice. Credit notes and settled or voided invoices owe nothing. */
export function dueOf(invoice: {
  kind: string;
  status: string;
  totalPaise: number;
  paidPaise: number;
  creditedPaise: number;
}): number {
  if (invoice.kind !== "invoice" || invoice.status === "paid" || invoice.status === "void")
    return 0;
  return Math.max(0, invoice.totalPaise - invoice.paidPaise - invoice.creditedPaise);
}

/** Memberships that still run or will run: a renewal goes after them. */
const RUNNING = new Set(["active", "trial", "frozen", "pending"]);

/** Start date for a renewal: the day after the last running membership ends, or today if none runs on. */
export function renewalStart(memberships: { status: string; endDate: string }[], today: string) {
  const lastEnd = memberships
    .filter((m) => RUNNING.has(m.status))
    .map((m) => m.endDate)
    .sort()
    .at(-1);
  return lastEnd && lastEnd >= today ? addDays(lastEnd, 1) : today;
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The date (YYYY-MM-DD) of a moment, by default now, where the gym is: not where the browser or server is. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

const dates = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
/** "2026-12-07" → "7 Dec 2026". A calendar date: no time zone may move it to another day. */
export const formatDate = (isoDate: string) => dates.format(new Date(`${isoDate}T00:00:00Z`));

/** "7 Dec, 6:30 pm" in the gym's time zone. */
export const formatDateTime = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));

const REFUSALS: Record<string, string> = {
  no_active_membership: "No running membership. Renew or sign them up to a plan first.",
  membership_paused: "Their membership is frozen. Unfreeze it to let them in.",
  wrong_branch: "Their plan does not cover this branch.",
  dues_unpaid: "They have unpaid dues past the grace period. Take a payment first.",
  invalid_code: "That pass code is not valid.",
  code_already_used: "That pass code was already used.",
};

/** Why the desk could not check someone in, in words for the person at the desk. */
export const refusalText = (reason: string | null) =>
  (reason && REFUSALS[reason]) ?? "Check-in not allowed.";
